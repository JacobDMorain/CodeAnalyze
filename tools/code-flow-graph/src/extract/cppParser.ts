import { existsSync, readFileSync } from "node:fs";
import { relative, resolve } from "node:path";
import Parser from "tree-sitter";
import CPP from "tree-sitter-cpp";
import type { ParsedCall, ParsedCppFile, ParsedFunction, ParsedStatement } from "./types";

type SyntaxNode = Parser.SyntaxNode;

function lineOf(point: { row: number }): number {
  return point.row + 1;
}

function normalizePath(path: string): string {
  return path.replace(/\\/g, "/");
}

function nodeText(source: string, node: SyntaxNode): string {
  return source.slice(node.startIndex, node.endIndex);
}

function functionName(node: SyntaxNode, source: string): string | undefined {
  const declarator = node.childForFieldName("declarator");
  if (!declarator) return undefined;

  const stack: SyntaxNode[] = [declarator];
  while (stack.length > 0) {
    const current = stack.pop() as SyntaxNode;
    if (current.type === "identifier" || current.type === "field_identifier") return nodeText(source, current);
    for (let index = current.namedChildCount - 1; index >= 0; index -= 1) {
      const child = current.namedChild(index);
      if (child) stack.push(child);
    }
  }
  return undefined;
}

function callName(node: SyntaxNode, source: string): string | undefined {
  const callee = node.childForFieldName("function");
  if (!callee) return undefined;
  if (callee.type === "identifier" || callee.type === "field_identifier") return nodeText(source, callee);

  const identifiers: string[] = [];
  const stack: SyntaxNode[] = [callee];
  while (stack.length > 0) {
    const current = stack.pop() as SyntaxNode;
    if (current.type === "identifier" || current.type === "field_identifier")
      identifiers.push(nodeText(source, current));
    for (let index = current.namedChildCount - 1; index >= 0; index -= 1) {
      const child = current.namedChild(index);
      if (child) stack.push(child);
    }
  }
  return identifiers.at(-1);
}

function callReceiver(node: SyntaxNode, source: string): string | undefined {
  const callee = node.childForFieldName("function");
  if (!callee) return undefined;
  if (callee.type === "field_expression" || callee.type === "qualified_identifier") {
    const identifiers = collectNodes(
      callee,
      (item) => item.type === "identifier" || item.type === "field_identifier" || item.type === "namespace_identifier",
    ).map((item) => nodeText(source, item));
    if (identifiers.length > 1) return identifiers.slice(0, -1).join("::");
  }
  const text = nodeText(source, callee);
  const dotIndex = Math.max(text.lastIndexOf("."), text.lastIndexOf("->"));
  if (dotIndex >= 0)
    return text
      .slice(0, dotIndex)
      .replace(/[-.>]+$/g, "")
      .trim();
  const qualifiedIndex = text.lastIndexOf("::");
  if (qualifiedIndex >= 0) return text.slice(0, qualifiedIndex).trim();
  return undefined;
}

function callArguments(node: SyntaxNode, source: string): string[] {
  const args = node.childForFieldName("arguments");
  if (!args) return [];
  const result: string[] = [];
  for (let index = 0; index < args.namedChildCount; index += 1) {
    const child = args.namedChild(index);
    if (child) result.push(nodeText(source, child).trim());
  }
  return result;
}

function collectNodes(root: SyntaxNode, predicate: (node: SyntaxNode) => boolean): SyntaxNode[] {
  const result: SyntaxNode[] = [];
  const stack: SyntaxNode[] = [root];
  while (stack.length > 0) {
    const current = stack.pop() as SyntaxNode;
    if (predicate(current)) result.push(current);
    for (let index = current.namedChildCount - 1; index >= 0; index -= 1) {
      const child = current.namedChild(index);
      if (child) stack.push(child);
    }
  }
  return result.sort((a, b) => a.startIndex - b.startIndex);
}

function collectCalls(source: string, node: SyntaxNode): ParsedCall[] {
  return collectNodes(node, (item) => item.type === "call_expression")
    .map((call): ParsedCall | undefined => {
      const name = callName(call, source);
      if (!name) return undefined;
      const receiver = callReceiver(call, source);
      return {
        name,
        text: nodeText(source, call),
        receiver,
        arguments: callArguments(call, source),
        qualifiedName: receiver ? `${receiver}::${name}` : name,
        lineStart: lineOf(call.startPosition),
        lineEnd: lineOf(call.endPosition),
        startIndex: call.startIndex,
        endIndex: call.endIndex,
      };
    })
    .filter((item): item is ParsedCall => Boolean(item));
}

function directStatements(body: SyntaxNode, source: string): ParsedStatement[] {
  const statements: ParsedStatement[] = [];
  for (let index = 0; index < body.namedChildCount; index += 1) {
    const child = body.namedChild(index);
    if (!child) continue;
    statements.push({
      type: child.type,
      text: nodeText(source, child),
      lineStart: lineOf(child.startPosition),
      lineEnd: lineOf(child.endPosition),
      startIndex: child.startIndex,
      endIndex: child.endIndex,
      calls: collectCalls(source, child),
      hasError: hasErrorLikeNode(child),
    });
  }
  return statements;
}

function hasErrorLikeNode(node: SyntaxNode): boolean {
  if (node.type === "ERROR" || node.type === "MISSING" || node.hasError) return true;
  for (let index = 0; index < node.namedChildCount; index += 1) {
    const child = node.namedChild(index);
    if (child && hasErrorLikeNode(child)) return true;
  }
  return false;
}

function enforceParserErrorThreshold(fn: ParsedFunction): void {
  const total = fn.statements.length;
  const skipped = fn.statements.filter((statement) => statement.hasError).length;
  if (skipped >= 2 && total > 0 && skipped / total > 0.2) {
    throw new Error(
      `ERROR [parser]: parser error threshold exceeded\nContext: ${fn.file}:${fn.lineStart}-${fn.lineEnd}`,
    );
  }
}

function parseSource(sourcePath: string, repoRoot: string, source: string): ParsedCppFile {
  const parser = new Parser();
  parser.setLanguage(CPP);
  const warnings: string[] = [];
  const relativeFile = normalizePath(relative(repoRoot, sourcePath));
  let tree: Parser.Tree;

  try {
    tree = parser.parse(source);
  } catch {
    return parseSourceFallback(sourcePath, repoRoot, source, [
      `Tree-sitter full-file parse failed for ${relativeFile}; using source-scan fallback.`,
    ]);
  }

  const functions = collectNodes(tree.rootNode, (node) => node.type === "function_definition")
    .map((node): ParsedFunction | undefined => {
      const name = functionName(node, source);
      const body = node.childForFieldName("body");
      if (!name || !body) return undefined;
      const signature = source.slice(node.startIndex, body.startIndex).trim();
      if (node.hasError) warnings.push(`Parser warning near ${relativeFile}:${lineOf(node.startPosition)}`);
      return {
        name,
        file: relativeFile,
        signature,
        lineStart: lineOf(node.startPosition),
        lineEnd: lineOf(node.endPosition),
        startIndex: node.startIndex,
        endIndex: node.endIndex,
        bodyStartLine: lineOf(body.startPosition),
        bodyEndLine: lineOf(body.endPosition),
        source: nodeText(source, node),
        bodySource: nodeText(source, body),
        statements: directStatements(body, source),
      };
    })
    .filter((item): item is ParsedFunction => Boolean(item));
  for (const fn of functions) enforceParserErrorThreshold(fn);

  return {
    sourcePath,
    relativeFile,
    source,
    functions,
    warnings,
    findCall(fn, callee) {
      return fn.statements.flatMap((statement) => statement.calls).find((call) => call.name === callee);
    },
    findAllCalls(fn, callee) {
      return fn.statements.flatMap((statement) => statement.calls).filter((call) => call.name === callee);
    },
  };
}

function lineStarts(source: string): number[] {
  const starts = [0];
  for (let index = 0; index < source.length; index += 1) {
    if (source[index] === "\n") starts.push(index + 1);
  }
  return starts;
}

function lineAt(starts: number[], index: number): number {
  let low = 0;
  let high = starts.length - 1;
  while (low <= high) {
    const mid = Math.floor((low + high) / 2);
    if (starts[mid] <= index) low = mid + 1;
    else high = mid - 1;
  }
  return high + 1;
}

function matchingBrace(source: string, openIndex: number): number {
  let depth = 0;
  let inString: string | null = null;
  let inLineComment = false;
  let inBlockComment = false;

  for (let index = openIndex; index < source.length; index += 1) {
    const char = source[index];
    const next = source[index + 1];

    if (inLineComment) {
      if (char === "\n") inLineComment = false;
      continue;
    }
    if (inBlockComment) {
      if (char === "*" && next === "/") {
        inBlockComment = false;
        index += 1;
      }
      continue;
    }
    if (inString) {
      if (char === "\\") {
        index += 1;
      } else if (char === inString) {
        inString = null;
      }
      continue;
    }
    if (char === "/" && next === "/") {
      inLineComment = true;
      index += 1;
      continue;
    }
    if (char === "/" && next === "*") {
      inBlockComment = true;
      index += 1;
      continue;
    }
    if (char === '"' || char === "'") {
      inString = char;
      continue;
    }
    if (char === "{") depth += 1;
    if (char === "}") {
      depth -= 1;
      if (depth === 0) return index;
    }
  }
  return -1;
}

const nonFunctionNames = new Set(["if", "for", "while", "switch", "catch"]);

function maskComments(source: string): string {
  const chars = source.split("");
  let inLineComment = false;
  let inBlockComment = false;
  let inString: string | null = null;

  for (let index = 0; index < chars.length; index += 1) {
    const char = chars[index];
    const next = chars[index + 1];
    if (inLineComment) {
      if (char === "\n") inLineComment = false;
      else chars[index] = " ";
      continue;
    }
    if (inBlockComment) {
      if (char === "*" && next === "/") {
        chars[index] = " ";
        chars[index + 1] = " ";
        inBlockComment = false;
        index += 1;
      } else if (char !== "\n") {
        chars[index] = " ";
      }
      continue;
    }
    if (inString) {
      if (char === "\\") {
        chars[index] = " ";
        if (next && next !== "\n") chars[index + 1] = " ";
        index += 1;
      } else if (char === inString) {
        chars[index] = " ";
        inString = null;
      } else if (char !== "\n") {
        chars[index] = " ";
      }
      continue;
    }
    if (char === "/" && next === "/") {
      chars[index] = " ";
      chars[index + 1] = " ";
      inLineComment = true;
      index += 1;
      continue;
    }
    if (char === "/" && next === "*") {
      chars[index] = " ";
      chars[index + 1] = " ";
      inBlockComment = true;
      index += 1;
      continue;
    }
    if (char === '"' || char === "'") {
      chars[index] = " ";
      inString = char;
    }
  }
  return chars.join("");
}

function functionCandidates(source: string): Array<{ name: string; start: number; bodyStart: number; end: number }> {
  const result: Array<{ name: string; start: number; bodyStart: number; end: number }> = [];
  const searchable = maskComments(source);
  const pattern = /([~A-Za-z_][\w:~]*)\s*\([^;{}]*\)\s*(?:const\s*)?\{/g;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(searchable))) {
    const rawName = match[1];
    const name = rawName.split("::").at(-1) ?? rawName;
    if (nonFunctionNames.has(name)) continue;
    const bodyStart = pattern.lastIndex - 1;
    const end = matchingBrace(source, bodyStart);
    if (end === -1) continue;
    result.push({ name, start: match.index, bodyStart, end });
    pattern.lastIndex = end + 1;
  }
  return result;
}

function callsFromText(text: string, starts: number[], absoluteStart: number): ParsedCall[] {
  const calls: ParsedCall[] = [];
  const searchable = maskComments(text);
  const pattern = /((?:[A-Za-z_][A-Za-z0-9_]*\s*(?:\.|->|::)\s*)*)([A-Za-z_][A-Za-z0-9_]*)\s*\(/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(searchable))) {
    const receiverText = (match[1] ?? "").trim();
    const name = match[2];
    if (nonFunctionNames.has(name) || name === "return" || name === "sizeof") continue;
    const callStart = absoluteStart + match.index;
    const openIndex = absoluteStart + pattern.lastIndex - 1;
    const closeIndex = matchingParen(maskComments(text), openIndex - absoluteStart);
    const relativeEnd = closeIndex >= 0 ? closeIndex + 1 : match.index + match[0].length;
    const callEnd = absoluteStart + relativeEnd;
    const receiver = receiverText
      ? receiverText
          .replace(/\s*(?:\.|->|::)\s*$/g, "")
          .replace(/\s*(?:\.|->|::)\s*/g, "::")
          .trim()
      : undefined;
    calls.push({
      name,
      text: text.slice(match.index, relativeEnd).trim(),
      receiver,
      arguments: splitArguments(text.slice(openIndex - absoluteStart + 1, relativeEnd - 1)),
      qualifiedName: receiver ? `${receiver}::${name}` : name,
      lineStart: lineAt(starts, callStart),
      lineEnd: lineAt(starts, callEnd),
      startIndex: callStart,
      endIndex: callEnd,
    });
  }
  return calls;
}

function matchingParen(text: string, openIndex: number): number {
  let depth = 0;
  let inString: string | null = null;
  for (let index = openIndex; index < text.length; index += 1) {
    const char = text[index];
    if (inString) {
      if (char === "\\") index += 1;
      else if (char === inString) inString = null;
      continue;
    }
    if (char === '"' || char === "'") {
      inString = char;
      continue;
    }
    if (char === "(") depth += 1;
    if (char === ")") {
      depth -= 1;
      if (depth === 0) return index;
    }
  }
  return -1;
}

function splitArguments(text: string): string[] {
  const args: string[] = [];
  let start = 0;
  let depth = 0;
  let inString: string | null = null;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (inString) {
      if (char === "\\") index += 1;
      else if (char === inString) inString = null;
      continue;
    }
    if (char === '"' || char === "'") {
      inString = char;
      continue;
    }
    if (char === "(" || char === "[" || char === "{") depth += 1;
    if (char === ")" || char === "]" || char === "}") depth = Math.max(0, depth - 1);
    if (char === "," && depth === 0) {
      const arg = text.slice(start, index).trim();
      if (arg) args.push(arg);
      start = index + 1;
    }
  }
  const tail = text.slice(start).trim();
  if (tail) args.push(tail);
  return args;
}

function classifyFallbackStatement(text: string): string {
  const trimmed = text.trim();
  if (trimmed.startsWith("if")) return "if_statement";
  if (trimmed.startsWith("for")) return "for_statement";
  if (trimmed.startsWith("while")) return "while_statement";
  if (trimmed.startsWith("do")) return "do_statement";
  if (trimmed.startsWith("switch")) return "switch_statement";
  if (trimmed.startsWith("return")) return "return_statement";
  if (/^(?:const\s+)?(?:auto|int|bool|double|float|size_t|std::|[A-Z][A-Za-z0-9_:<>]+\s)/.test(trimmed)) {
    return "declaration";
  }
  return "expression_statement";
}

function fallbackStatements(source: string, starts: number[], bodyStart: number, bodyEnd: number): ParsedStatement[] {
  const statements: ParsedStatement[] = [];
  let statementStart = bodyStart + 1;
  let depth = 0;
  let parens = 0;
  let inString: string | null = null;
  let inLineComment = false;
  let inBlockComment = false;

  for (let index = bodyStart + 1; index < bodyEnd; index += 1) {
    const char = source[index];
    const next = source[index + 1];

    if (inLineComment) {
      if (char === "\n") inLineComment = false;
      continue;
    }
    if (inBlockComment) {
      if (char === "*" && next === "/") {
        inBlockComment = false;
        index += 1;
      }
      continue;
    }
    if (inString) {
      if (char === "\\") index += 1;
      else if (char === inString) inString = null;
      continue;
    }
    if (char === "/" && next === "/") {
      inLineComment = true;
      index += 1;
      continue;
    }
    if (char === "/" && next === "*") {
      inBlockComment = true;
      index += 1;
      continue;
    }
    if (char === '"' || char === "'") {
      inString = char;
      continue;
    }
    if (char === "(") parens += 1;
    if (char === ")") parens = Math.max(0, parens - 1);
    if (char === "{") depth += 1;
    if (char === "}") depth = Math.max(0, depth - 1);

    const closesTopBlock = depth === 0 && char === "}" && parens === 0;
    const endsStatement = depth === 0 && parens === 0 && (char === ";" || closesTopBlock);
    if (!endsStatement) continue;

    const text = source.slice(statementStart, index + 1).trim();
    if (text) {
      const hasError = /(^|\s)(@@@|\?\?\?)(\s|$)/.test(text);
      const statementEnd = index + 1;
      statements.push({
        type: classifyFallbackStatement(text),
        text,
        lineStart: lineAt(starts, statementStart),
        lineEnd: lineAt(starts, index),
        startIndex: statementStart,
        endIndex: statementEnd,
        calls: callsFromText(text, starts, statementStart),
        hasError,
      });
    }
    statementStart = index + 1;
  }
  return statements;
}

function parseSourceFallback(sourcePath: string, repoRoot: string, source: string, warnings: string[]): ParsedCppFile {
  const starts = lineStarts(source);
  const relativeFile = normalizePath(relative(repoRoot, sourcePath));
  const functions = functionCandidates(source).map((candidate): ParsedFunction => {
    const signature = source.slice(candidate.start, candidate.bodyStart).trim();
    const bodyText = source.slice(candidate.bodyStart, candidate.end + 1);
    const fallbackErrorTokens = (bodyText.match(/@@@|\?\?\?/g) ?? []).length;
    if (fallbackErrorTokens >= 2) {
      throw new Error(
        `ERROR [parser]: parser error threshold exceeded\nContext: ${relativeFile}:${lineAt(starts, candidate.start)}-${lineAt(starts, candidate.end)}`,
      );
    }
    return {
      name: candidate.name,
      file: relativeFile,
      signature,
      lineStart: lineAt(starts, candidate.start),
      lineEnd: lineAt(starts, candidate.end),
      startIndex: candidate.start,
      endIndex: candidate.end + 1,
      bodyStartLine: lineAt(starts, candidate.bodyStart),
      bodyEndLine: lineAt(starts, candidate.end),
      source: source.slice(candidate.start, candidate.end + 1),
      bodySource: source.slice(candidate.bodyStart, candidate.end + 1),
      statements: fallbackStatements(source, starts, candidate.bodyStart, candidate.end),
    };
  });
  for (const fn of functions) enforceParserErrorThreshold(fn);

  return {
    sourcePath,
    relativeFile,
    source,
    functions,
    warnings,
    findCall(fn, callee) {
      return fn.statements.flatMap((statement) => statement.calls).find((call) => call.name === callee);
    },
    findAllCalls(fn, callee) {
      return fn.statements.flatMap((statement) => statement.calls).filter((call) => call.name === callee);
    },
  };
}

export function parseCppFile(sourcePath: string, repoRoot = resolve(".")): ParsedCppFile {
  const resolvedSource = resolve(sourcePath);
  if (!existsSync(resolvedSource)) throw new Error(`ERROR [source]: source file not found\nContext: ${resolvedSource}`);

  const buffer = readFileSync(resolvedSource);
  let source: string;
  try {
    source = new TextDecoder("utf-8", { fatal: true }).decode(buffer);
  } catch {
    throw new Error(`ERROR [source]: source encoding error\nContext: ${resolvedSource}`);
  }
  return parseSource(resolvedSource, resolve(repoRoot), source);
}

export function parseCppSource(sourcePath: string, repoRoot: string, source: string): ParsedCppFile {
  return parseSource(resolve(sourcePath), resolve(repoRoot), source);
}
