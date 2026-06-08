import type { CodeFlowEdge, CodeFlowNode, CodeFlowSubgraph, NodeKind } from "../schema";
import { classifyStatement } from "./statementClassifier";
import { slugForStatement, summarizeNode } from "./summary";
import type { ParsedCppFile, ParsedFunction, ParsedStatement, SlicerOptions } from "./types";

const trivialCalls = new Set([
  "size",
  "empty",
  "begin",
  "end",
  "front",
  "back",
  "push_back",
  "reserve",
  "clear",
  "assert",
  "debug_out_path",
]);

const domainTerms = ["area", "support", "layer", "contact", "interface", "collision", "avoidance", "merge", "split"];

const dataTerms = ["move_bounds", "overhangs", "contacts", "interfaces", "layers"];

function uniqueId(base: string, used: Set<string>): string {
  let candidate = base;
  let suffix = 2;
  while (used.has(candidate)) {
    candidate = `${base}_${suffix}`;
    suffix += 1;
  }
  used.add(candidate);
  return candidate;
}

function isDeclarationLike(statement: ParsedStatement): boolean {
  return ["declaration", "init_declarator", "structured_binding_declaration"].includes(statement.type);
}

function importantCallForStatement(
  parsed: ParsedCppFile,
  statement: ParsedStatement,
  options: SlicerOptions,
): ParsedStatement["calls"][number] | undefined {
  const sameFileFunctions = new Set(parsed.functions.map((fn) => fn.name));
  const ranked = statement.calls
    .map((call) => {
      if (call.name === options.expandedSymbol) return { call, rank: 4 };
      if (options.importantCalls.has(call.name)) return { call, rank: 3 };
      if (sameFileFunctions.has(call.name)) return { call, rank: 2 };
      if (call.receiver && options.domainReceivers?.has(call.receiver)) return { call, rank: 1 };
      return { call, rank: 0 };
    })
    .filter(({ call, rank }) => {
      if (rank > 0) return true;
      if (trivialCalls.has(call.name)) return false;
      const signals = [
        sameFileFunctions.has(call.name),
        domainTerms.some((term) => call.name.toLowerCase().includes(term)),
        call.lineEnd > call.lineStart,
        statement.text.trim().startsWith(call.text.trim()),
        dataTerms.some((term) => statement.text.includes(term)),
      ].filter(Boolean).length;
      return (sameFileFunctions.has(call.name) && call.lineEnd > call.lineStart) || signals >= 2;
    })
    .sort((a, b) => b.rank - a.rank || a.call.startIndex - b.call.startIndex);
  return ranked[0]?.call;
}

function shouldStartGroup(previous: ParsedStatement | undefined, current: ParsedStatement, kind: NodeKind): boolean {
  if (!previous) return true;
  const previousKind = classifyStatement(previous, false);
  if (kind !== "semantic_block") return true;
  if (previous.lineEnd + 3 < current.lineStart) return true;
  if (isDeclarationLike(previous) !== isDeclarationLike(current)) return true;
  return previousKind !== "semantic_block";
}

function makeEdge(source: CodeFlowNode, target: CodeFlowNode, prefix: string): CodeFlowEdge {
  const sourceSlug = source.id.split(".").at(-1) ?? source.id;
  const targetSlug = target.id.split(".").at(-1) ?? target.id;
  return {
    id: `edge.${prefix}.${sourceSlug}.to.${targetSlug}`,
    source: source.id,
    target: target.id,
    kind: "control_flow",
    label: "next",
    condition: "source order",
    loop: source.kind === "loop",
    recursive: false,
    dataDependency: [],
    notes: "Generated sequential edge from C++ source order.",
  };
}

export function extractFunctionSubgraph(
  parsed: ParsedCppFile,
  fn: ParsedFunction,
  options: SlicerOptions,
): CodeFlowSubgraph {
  const usedIds = new Set<string>();
  const nodes: CodeFlowNode[] = [];
  const groups: Array<{ kind: NodeKind; statements: ParsedStatement[]; importantCallName?: string }> = [];

  for (const statement of fn.statements) {
    if (statement.hasError) continue;
    const importantCall = importantCallForStatement(parsed, statement, options);
    const kind = classifyStatement(statement, Boolean(importantCall));
    const previousGroup = groups.at(-1);
    const previousStatement = previousGroup?.statements.at(-1);
    if (
      kind === "semantic_block" &&
      previousGroup?.kind === "semantic_block" &&
      !importantCall &&
      !shouldStartGroup(previousStatement, statement, kind)
    ) {
      previousGroup.statements.push(statement);
    } else {
      groups.push({
        kind,
        statements: [statement],
        importantCallName: importantCall?.name,
      });
    }
  }

  for (const [index, group] of groups.slice(0, 20).entries()) {
    const importantCall = group.importantCallName
      ? group.statements.flatMap((statement) => statement.calls).find((call) => call.name === group.importantCallName)
      : undefined;
    const baseSlug = slugForStatement(group.statements[0], `${group.kind}_${index + 1}`);
    const id = uniqueId(`${options.nodePrefix}.${baseSlug}`, usedIds);
    nodes.push(summarizeNode(id, group.kind, parsed.relativeFile, fn, group.statements, importantCall));
  }

  if (nodes.length === 0) {
    nodes.push({
      id: `${options.nodePrefix}.empty`,
      title: `${fn.name} empty body`,
      kind: "semantic_block",
      file: parsed.relativeFile,
      scope: "block",
      lineStart: fn.bodyStartLine,
      lineEnd: fn.bodyEndLine,
      startIndex: fn.startIndex,
      endIndex: fn.endIndex,
      summary: `No direct statements extracted from ${fn.name}.`,
      details: [
        `Generated by code-flow-graph extract for ${fn.name}.`,
        "Function body has no direct extracted statements.",
      ],
      inputs: [],
      outputs: [],
      mutates: [],
      tags: ["generated"],
      aliases: [],
    });
  }

  const edges = nodes.slice(0, -1).map((node, index) => makeEdge(node, nodes[index + 1], options.nodePrefix));

  return {
    id: options.graphId,
    title: `${fn.name} internal flow`,
    ownerNodeId: options.ownerNodeId,
    tags: ["generated"],
    entryNodeId: nodes[0]?.id ?? `${options.nodePrefix}.empty`,
    nodes,
    edges,
  };
}
