import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { parseCppFile } from "../../../../code-flow-graph/src/extract/cppParser";
import { buildSymbolIndex } from "../../../../code-flow-graph/src/extract/symbolIndex";
import type { ParsedCall, ParsedCppFile, ParsedFunction } from "../../../../code-flow-graph/src/extract/types";
import type { KnowledgePackConfig, SourceSpan, UnresolvedCallFact } from "../../model";
import { fromRepoRelative } from "../../pathUtils";

export interface AnalyzedFunction {
  fn: ParsedFunction;
  depth: number;
  calls: ParsedCall[];
  calledBy: Set<string>;
}

export interface CppAnalysisResult {
  parsedFiles: ParsedCppFile[];
  functions: Map<string, AnalyzedFunction>;
  unresolved: UnresolvedCallFact[];
  warnings: Array<{ code: string; message: string; file?: string; line?: number }>;
}

function span(
  file: string,
  item: { lineStart: number; lineEnd: number; startIndex?: number; endIndex?: number },
): SourceSpan {
  return {
    file,
    lineStart: item.lineStart,
    lineEnd: item.lineEnd,
    startIndex: item.startIndex,
    endIndex: item.endIndex,
  };
}

function parseConfiguredSources(config: KnowledgePackConfig): {
  parsedFiles: ParsedCppFile[];
  warnings: Array<{ code: string; message: string; file?: string; line?: number }>;
} {
  const warnings: Array<{ code: string; message: string; file?: string; line?: number }> = [];
  const parsedFiles: ParsedCppFile[] = [];
  for (const source of config.analysisSources) {
    const absolute = fromRepoRelative(config.repoRoot, source);
    if (!existsSync(absolute)) {
      if (source === config.entry.source) throw new Error(`Entry source not found: ${source}`);
      warnings.push({ code: "source_not_found", message: `Source file not found: ${source}`, file: source });
      continue;
    }
    try {
      const parsed = parseCppFile(absolute, config.repoRoot);
      parsedFiles.push(parsed);
      for (const warning of parsed.warnings) warnings.push({ code: "parse_warning", message: warning, file: source });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (source === config.entry.source) throw error;
      warnings.push({ code: "parse_failed", message, file: source });
    }
  }
  return { parsedFiles, warnings };
}

function findEntry(parsedFiles: ParsedCppFile[], config: KnowledgePackConfig): ParsedFunction {
  let candidates = parsedFiles
    .flatMap((parsed) => parsed.functions)
    .filter((fn) => fn.name === config.entry.symbol && fn.file === config.entry.source);
  if (config.entry.namespace) {
    candidates = candidates.filter((fn) => fn.signature.includes(`${config.entry.namespace}::${config.entry.symbol}`));
  }
  if (config.entry.signature) {
    candidates = candidates.filter((fn) => fn.signature.includes(config.entry.signature as string));
  }
  if (candidates.length === 0) throw new Error(`Entry symbol not found: ${config.entry.symbol}`);
  if (candidates.length > 1) throw new Error(`overload_ambiguous: ${config.entry.symbol}`);
  return candidates[0];
}

export function analyzeCpp(config: KnowledgePackConfig): CppAnalysisResult {
  const { parsedFiles, warnings } = parseConfiguredSources(config);
  const symbolIndex = buildSymbolIndex(parsedFiles);
  const entry = findEntry(parsedFiles, config);
  const functions = new Map<string, AnalyzedFunction>();
  const unresolved: UnresolvedCallFact[] = [];
  const queue: Array<{ fn: ParsedFunction; depth: number; caller?: string }> = [{ fn: entry, depth: 0 }];
  const maxFunctions = config.recursion.maxFunctions ?? 80;
  const maxDepth = config.recursion.maxDepth ?? 3;

  while (queue.length > 0 && functions.size < maxFunctions) {
    const { fn, depth, caller } = queue.shift() as { fn: ParsedFunction; depth: number; caller?: string };
    const existing = functions.get(fn.name);
    if (existing) {
      if (caller) existing.calledBy.add(caller);
      continue;
    }
    const calls = fn.statements.flatMap((statement) => statement.calls);
    const analyzed: AnalyzedFunction = { fn, depth, calls, calledBy: new Set(caller ? [caller] : []) };
    functions.set(fn.name, analyzed);

    for (const call of calls) {
      const resolution = symbolIndex.resolve({ name: call.name, receiver: call.receiver });
      if (resolution.status === "resolved") {
        if (depth + 1 <= maxDepth && resolution.fn) {
          queue.push({ fn: resolution.fn, depth: depth + 1, caller: fn.name });
        } else {
          unresolved.push({
            symbol: call.name,
            reason: "depth_limit",
            callSite: span(fn.file, call),
          });
        }
      } else if (resolution.status === "ambiguous") {
        unresolved.push({
          symbol: call.name,
          reason: "overload_ambiguous",
          callSite: span(fn.file, call),
          candidateDefinitions: resolution.candidates.map(
            (candidate) => `${candidate.file}:${candidate.lineStart}-${candidate.lineEnd}`,
          ),
        });
      } else if (config.recursion.includeExternalCalls) {
        unresolved.push({
          symbol: call.name,
          reason: "definition_not_found",
          callSite: span(fn.file, call),
        });
      }
    }
  }

  return { parsedFiles, functions, unresolved, warnings };
}

export function runCppSpike(config: KnowledgePackConfig): {
  totalCallSites: number;
  resolvedCallSites: number;
  unresolvedCallSites: number;
  unresolvedRate: number;
  warnings: Array<{ code: string; message: string; file?: string; line?: number }>;
  compileCommandsFound: boolean;
} {
  const { parsedFiles, warnings } = parseConfiguredSources(config);
  const symbolIndex = buildSymbolIndex(parsedFiles);
  const calls = parsedFiles.flatMap((parsed) =>
    parsed.functions.flatMap((fn) => fn.statements.flatMap((st) => st.calls)),
  );
  const resolved = calls.filter(
    (call) => symbolIndex.resolve({ name: call.name, receiver: call.receiver }).status === "resolved",
  );
  return {
    totalCallSites: calls.length,
    resolvedCallSites: resolved.length,
    unresolvedCallSites: calls.length - resolved.length,
    unresolvedRate: calls.length === 0 ? 0 : (calls.length - resolved.length) / calls.length,
    warnings,
    compileCommandsFound: existsSync(resolve(config.repoRoot, "compile_commands.json")),
  };
}
