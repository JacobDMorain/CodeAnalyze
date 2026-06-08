import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { execFileSync } from "node:child_process";
import { locateAllCallsInSubgraph } from "./callLocator";
import { promoteCallSites, type PromotionMode } from "./callSitePromoter";
import { parseCppFile } from "./cppParser";
import { expansionIds } from "./idPolicy";
import { extractFunctionSubgraph } from "./slicer";
import { buildSymbolIndex, type DefinitionResolution } from "./symbolIndex";
import { normalizeGraph, validateGraph, type CodeFlowGraph, type CodeFlowSubgraph } from "../schema";
import type { LocatedCall, ParsedFunction } from "./types";

export interface ExtractPipelineOptions {
  source: string;
  includeSources: string[];
  symbol: string;
  expands: string[];
  parentGraphId: string;
  containingNodeId?: string;
  graphPath: string;
  outDir: string;
  noEmit: boolean;
  autoPromoteCalls: Set<string>;
  domainReceivers: Set<string>;
  externalCallNode: boolean;
  promotionMode: PromotionMode;
  summary?: "deterministic" | "llm" | "none";
}

export interface ExtractPipelineResult {
  exitCode: number;
  warnings: string[];
  notes: string[];
}

function selectFunction(functions: ParsedFunction[], name: string): ParsedFunction | undefined {
  const matches = functions.filter((fn) => fn.name === name);
  return matches.length === 1 ? matches[0] : undefined;
}

function inferRepoRoot(sourcePath: string): string {
  let current = dirname(sourcePath);
  for (let depth = 0; depth < 12; depth += 1) {
    if (existsSync(resolve(current, "src")) && existsSync(resolve(current, "docs"))) return current;
    const parent = dirname(current);
    if (parent === current) break;
    current = parent;
  }
  return resolve(".");
}

function emitViewer(graphPath: string, outDir: string): void {
  const npmExecPath = process.env.npm_execpath;
  if (npmExecPath) {
    execFileSync(process.execPath, [npmExecPath, "run", "emit", "--", "--graph", graphPath, "--out", outDir], {
      stdio: "inherit",
    });
  } else {
    execFileSync(
      process.platform === "win32" ? "npm.cmd" : "npm",
      ["run", "emit", "--", "--graph", graphPath, "--out", outDir],
      { stdio: "inherit" },
    );
  }
}

function resolutionKey(resolution: DefinitionResolution, fallback: string): string {
  if (resolution.status !== "resolved") return fallback;
  return `${resolution.file}:${resolution.lineStart}:${resolution.lineEnd}:${fallback}`;
}

function definitionForNode(resolution: DefinitionResolution, childGraphId?: string): DefinitionResolution {
  if (resolution.status !== "resolved") return resolution;
  return {
    ...resolution,
    childGraphId,
  };
}

function childGraphForResolution(
  parentGraphId: string,
  callee: string,
  resolution: DefinitionResolution,
  ownerNodeId: string,
  summary: "deterministic" | "llm" | "none",
): CodeFlowSubgraph | undefined {
  if (resolution.status !== "resolved" || !resolution.parsed || !resolution.fn) return undefined;
  const ids = expansionIds({ parentGraphId, expandedSymbol: callee });
  return extractFunctionSubgraph(resolution.parsed, resolution.fn, {
    graphId: ids.childGraphId,
    ownerNodeId,
    nodePrefix: ids.childNodePrefix,
    importantCalls: new Set(),
    expandedSymbol: callee,
    summary,
  });
}

export function runExtractPipeline(options: ExtractPipelineOptions): ExtractPipelineResult {
  if (options.promotionMode === "replace_legacy") {
    return { exitCode: 6, warnings: ["replace_legacy is not implemented in runExtractPipeline"], notes: [] };
  }

  const sourcePath = resolve(options.source);
  const graphPath = resolve(options.graphPath);
  const repoRoot = inferRepoRoot(sourcePath);
  const parsed = parseCppFile(sourcePath, repoRoot);
  const includes = options.includeSources.map((source) => parseCppFile(resolve(source), repoRoot));
  const parentFn = selectFunction(parsed.functions, options.symbol);
  if (!parentFn)
    return { exitCode: 3, warnings: [`parent symbol not found or ambiguous: ${options.symbol}`], notes: [] };

  const graph = normalizeGraph(JSON.parse(readFileSync(graphPath, "utf8")));
  const parentSubgraph = graph.graphs.find((item) => item.id === options.parentGraphId);
  if (!parentSubgraph)
    return { exitCode: 4, warnings: [`parent graph not found: ${options.parentGraphId}`], notes: [] };

  const locatedCalls: LocatedCall[] = [];
  for (const expandedSymbol of options.expands) {
    locatedCalls.push(
      ...locateAllCallsInSubgraph({
        parsed,
        parentFunction: parentFn,
        parentSubgraph,
        expandedSymbol,
        containingNodeId: options.containingNodeId,
      }),
    );
  }
  if (locatedCalls.length === 0) return { exitCode: 3, warnings: ["no expanded call sites found"], notes: [] };

  const symbolIndex = buildSymbolIndex([parsed, ...includes]);
  const childGraphIdsByDefinition = new Map<string, string>();
  const definitions = new Map<string, DefinitionResolution>();
  const childGraphs: CodeFlowSubgraph[] = [];

  for (const located of locatedCalls) {
    const rawResolution = symbolIndex.resolve({
      name: located.call.name,
      receiver: located.call.receiver,
      file: parsed.relativeFile,
    });
    const key = resolutionKey(rawResolution, located.call.name);
    const ids = expansionIds({ parentGraphId: options.parentGraphId, expandedSymbol: located.call.name });
    const childGraphId =
      rawResolution.status === "resolved" ? (childGraphIdsByDefinition.get(key) ?? ids.childGraphId) : undefined;
    if (childGraphId) childGraphIdsByDefinition.set(key, childGraphId);
    definitions.set(located.call.name, definitionForNode(rawResolution, childGraphId));
  }

  const promotedPreview = promoteCallSites(graph, {
    parentGraphId: options.parentGraphId,
    locatedCalls,
    definitions,
    mode: "insert_call_nodes",
  });
  if (promotedPreview.conflicts.length > 0) {
    return { exitCode: 4, warnings: promotedPreview.conflicts, notes: promotedPreview.notes };
  }

  const promotedParent = promotedPreview.graph.graphs.find((item) => item.id === options.parentGraphId)!;
  for (const located of locatedCalls) {
    const resolution = definitions.get(located.call.name);
    if (!resolution || resolution.status !== "resolved" || !resolution.childGraphId) continue;
    if (
      promotedPreview.graph.graphs.some((item) => item.id === resolution.childGraphId) ||
      childGraphs.some((item) => item.id === resolution.childGraphId)
    ) {
      continue;
    }
    const ownerNode = promotedParent.nodes.find(
      (node) => node.callSite?.callee === located.call.name && node.lineStart === located.call.lineStart,
    );
    if (!ownerNode) continue;
    const child = childGraphForResolution(
      options.parentGraphId,
      located.call.name,
      resolution,
      ownerNode.id,
      options.summary ?? "deterministic",
    );
    if (child) childGraphs.push(child);
  }

  const nextGraph: CodeFlowGraph = {
    ...promotedPreview.graph,
    graphs: [
      ...promotedPreview.graph.graphs.filter((item) => !childGraphs.some((child) => child.id === item.id)),
      ...childGraphs,
    ],
  };
  const validation = validateGraph(nextGraph);
  if (validation.errors.length > 0) return { exitCode: 1, warnings: validation.errors, notes: promotedPreview.notes };

  mkdirSync(dirname(graphPath), { recursive: true });
  writeFileSync(graphPath, `${JSON.stringify(nextGraph, null, 2)}\n`, "utf8");
  if (!options.noEmit) {
    mkdirSync(resolve(options.outDir), { recursive: true });
    emitViewer(graphPath, resolve(options.outDir));
  }
  return { exitCode: 0, warnings: validation.warnings, notes: promotedPreview.notes };
}
