import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { execFileSync } from "node:child_process";
import { parseCppFile } from "./cppParser";
import { extractFunctionSubgraph } from "./slicer";
import { promoteCallExpansion, replaceExistingChildGraph } from "./mergeGraph";
import { expansionIds } from "./idPolicy";
import { promoteNestedCallExpansion } from "./nestedMerge";
import { normalizeGraph, validateGraph, type CodeFlowGraph } from "../schema";
import { runExtractPipeline } from "./extractPipeline";
import type { ParsedFunction } from "./types";

interface ExtractArgs {
  source: string;
  symbol: string;
  expand: string;
  graph: string;
  out: string;
  dryRun: boolean;
  mode: "promote-call" | "replace-child";
  noEmit: boolean;
  summary: "deterministic" | "llm" | "none";
  symbolLine?: number;
  expandLine?: number;
  parentGraph?: string;
  containingNode?: string;
  metadataMap?: Record<string, "prepare" | "call" | "both">;
  importantCalls: Set<string>;
  includeSources: string[];
  promotionMode?: "insert_call_nodes" | "replace_legacy" | "split_context";
  autoPromoteCalls: Set<string>;
  domainReceivers: Set<string>;
  externalCallNode: boolean;
  importanceConfig?: string;
}

function error(code: string, message: string, context: string): void {
  console.error(`ERROR [${code}]: ${message}`);
  console.error(`Context: ${context}`);
}

function readArg(args: string[], name: string): string | undefined {
  const index = args.indexOf(name);
  if (index === -1 || index + 1 >= args.length) return undefined;
  return args[index + 1];
}

function readRepeatable(args: string[], name: string): string[] {
  const values: string[] = [];
  for (let index = 0; index < args.length; index += 1) {
    if (args[index] === name && args[index + 1]) values.push(args[index + 1]);
  }
  return values;
}

function commaSet(value: string | undefined): Set<string> {
  return new Set(
    (value ?? "")
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean),
  );
}

function readImportanceConfig(path: string | undefined): {
  autoPromoteCalls: Set<string>;
  domainReceivers: Set<string>;
} {
  if (!path) return { autoPromoteCalls: new Set(), domainReceivers: new Set() };
  const raw = JSON.parse(readFileSync(resolve(path), "utf8")) as {
    autoPromoteCalls?: string[];
    domainReceivers?: string[];
  };
  return {
    autoPromoteCalls: new Set(raw.autoPromoteCalls ?? []),
    domainReceivers: new Set(raw.domainReceivers ?? []),
  };
}

function parseArgs(args: string[]): ExtractArgs | undefined {
  const source = readArg(args, "--source");
  const symbol = readArg(args, "--symbol");
  const expand = readArg(args, "--expand");
  const graph = readArg(args, "--graph");
  const out = readArg(args, "--out");
  if (!source || !symbol || !expand || !graph || !out) return undefined;
  if (readRepeatable(args, "--expand").length !== 1) {
    error("usage", "extract accepts exactly one --expand argument", "--expand");
    return undefined;
  }

  const mode = (readArg(args, "--mode") ?? "promote-call") as ExtractArgs["mode"];
  const summary = (readArg(args, "--summary") ?? "deterministic") as ExtractArgs["summary"];
  if (!["promote-call", "replace-child"].includes(mode)) return undefined;
  if (!["deterministic", "llm", "none"].includes(summary)) return undefined;

  const metadata = readArg(args, "--metadata-map");
  const promotionMode = readArg(args, "--promotion-mode") as ExtractArgs["promotionMode"] | undefined;
  if (promotionMode && !["insert_call_nodes", "replace_legacy", "split_context"].includes(promotionMode)) {
    error("args", "invalid promotion mode", promotionMode);
    return undefined;
  }
  const config = readImportanceConfig(readArg(args, "--importance-config"));
  const autoPromoteCalls = commaSet(readArg(args, "--auto-promote-calls"));
  for (const item of config.autoPromoteCalls) autoPromoteCalls.add(item);
  const domainReceivers = commaSet(readArg(args, "--domain-receivers"));
  for (const item of config.domainReceivers) domainReceivers.add(item);
  return {
    source,
    symbol,
    expand,
    graph,
    out,
    dryRun: args.includes("--dry-run"),
    mode,
    noEmit: args.includes("--no-emit"),
    summary,
    symbolLine: readArg(args, "--symbol-line") ? Number(readArg(args, "--symbol-line")) : undefined,
    expandLine: readArg(args, "--expand-line") ? Number(readArg(args, "--expand-line")) : undefined,
    parentGraph: readArg(args, "--parent-graph"),
    containingNode: readArg(args, "--containing-node"),
    metadataMap: metadata ? (JSON.parse(metadata) as Record<string, "prepare" | "call" | "both">) : undefined,
    importantCalls: new Set(readRepeatable(args, "--important-call")),
    includeSources: readRepeatable(args, "--include-source"),
    promotionMode,
    autoPromoteCalls,
    domainReceivers,
    externalCallNode: args.includes("--external-call-node"),
    importanceConfig: readArg(args, "--importance-config"),
  };
}

function selectFunction(functions: ParsedFunction[], name: string, line?: number): ParsedFunction | undefined {
  const matches = functions.filter((fn) => fn.name === name);
  if (line !== undefined) return matches.find((fn) => fn.lineStart <= line && line <= fn.lineEnd);
  return matches.length === 1 ? matches[0] : undefined;
}

function emitViewer(graphPath: string, outDir: string): number {
  const npmExecPath = process.env.npm_execpath;
  try {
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
  } catch {
    error("emit", "viewer build failed", outDir);
    return 1;
  }
  return 0;
}

function writeWithLock(path: string, graph: CodeFlowGraph): boolean {
  const lockPath = `${path}.lock`;
  if (existsSync(lockPath)) return false;
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(lockPath, String(Date.now()), "utf8");
  try {
    writeFileSync(path, `${JSON.stringify(graph, null, 2)}\n`, "utf8");
  } finally {
    rmSync(lockPath, { force: true });
  }
  return true;
}

function inferRepoRoot(sourcePath: string): string {
  let current = dirname(sourcePath);
  for (let depth = 0; depth < 12; depth += 1) {
    if (existsSync(join(current, "src")) && existsSync(join(current, "docs"))) return current;
    if (existsSync(join(current, "package.json")) && existsSync(join(current, "src"))) return current;
    const parent = dirname(current);
    if (parent === current) break;
    current = parent;
  }
  return resolve(".");
}

export function extractCommand(args: string[]): number {
  const parsedArgs = parseArgs(args);
  if (!parsedArgs) {
    error("usage", "missing or invalid extract arguments", "--source --symbol --expand --graph --out");
    return 6;
  }

  const sourcePath = resolve(parsedArgs.source);
  const graphPath = resolve(parsedArgs.graph);
  const outDir = resolve(parsedArgs.out);

  if (parsedArgs.promotionMode === "split_context") {
    error("args", "split_context is not implemented in v0.3", "--promotion-mode split_context");
    return 6;
  }

  if (!existsSync(sourcePath)) {
    error("source", "source file not found", sourcePath);
    return 2;
  }
  if (!existsSync(graphPath)) {
    error("graph", "graph file not found", graphPath);
    return 1;
  }

  const useV03Pipeline =
    parsedArgs.parentGraph &&
    (parsedArgs.promotionMode === "insert_call_nodes" ||
      parsedArgs.includeSources.length > 0 ||
      parsedArgs.autoPromoteCalls.size > 0 ||
      parsedArgs.domainReceivers.size > 0 ||
      parsedArgs.externalCallNode);
  if (useV03Pipeline) {
    try {
      const result = runExtractPipeline({
        source: sourcePath,
        includeSources: parsedArgs.includeSources,
        symbol: parsedArgs.symbol,
        expands: [parsedArgs.expand],
        parentGraphId: parsedArgs.parentGraph as string,
        containingNodeId: parsedArgs.containingNode,
        graphPath,
        outDir,
        noEmit: parsedArgs.noEmit || parsedArgs.dryRun,
        autoPromoteCalls: new Set([...parsedArgs.autoPromoteCalls, parsedArgs.expand]),
        domainReceivers: parsedArgs.domainReceivers,
        externalCallNode: parsedArgs.externalCallNode,
        promotionMode: "insert_call_nodes",
        summary: parsedArgs.summary,
      });
      for (const warning of result.warnings) console.warn(`Warning: ${warning}`);
      if (parsedArgs.dryRun) {
        console.log(
          JSON.stringify(
            { planned: { mode: "insert_call_nodes" }, notes: result.notes, warnings: result.warnings },
            null,
            2,
          ),
        );
      }
      return result.exitCode;
    } catch (exception) {
      error("extract", exception instanceof Error ? exception.message : String(exception), sourcePath);
      return 5;
    }
  }

  try {
    const repoRoot = inferRepoRoot(sourcePath);
    const parsed = parseCppFile(sourcePath, repoRoot);
    const parentFn = selectFunction(parsed.functions, parsedArgs.symbol, parsedArgs.symbolLine);
    const helperFn = selectFunction(parsed.functions, parsedArgs.expand, parsedArgs.expandLine);
    if (!parentFn) {
      error("symbol", "parent symbol not found or ambiguous", parsedArgs.symbol);
      return 3;
    }
    if (!helperFn) {
      error("symbol", "expanded helper not found or ambiguous", parsedArgs.expand);
      return 3;
    }
    const isLegacyRootPromotion =
      !parsedArgs.parentGraph &&
      parsedArgs.symbol === "generate_support_areas" &&
      (parsedArgs.expand === "generate_initial_areas" || parsedArgs.expand === "build_support_layers");
    const legacyExpandedSymbol = "generate_initial_areas";
    if (!parsedArgs.parentGraph && !isLegacyRootPromotion) {
      console.error(
        "Root extraction without --parent-graph is only supported for the legacy generate_support_areas -> generate_initial_areas adapter.",
      );
      console.error("Use --parent-graph <graph-id> to promote a call inside an existing generated subgraph.");
      return 1;
    }
    const legacyCall = parsed.findCall(parentFn, parsedArgs.expand);
    if (isLegacyRootPromotion && !legacyCall && parsedArgs.expand !== "build_support_layers") {
      error(
        "symbol",
        "expanded helper call not found in parent symbol",
        `${parsedArgs.symbol} -> ${parsedArgs.expand}`,
      );
      return 3;
    }

    const legacyIds = expansionIds({
      parentGraphId: "gsa.graph.generate_support_areas",
      expandedSymbol: legacyExpandedSymbol,
    });
    const nestedIds = parsedArgs.parentGraph
      ? expansionIds({
          parentGraphId: parsedArgs.parentGraph,
          expandedSymbol: parsedArgs.expand,
        })
      : legacyIds;
    const childGraph = extractFunctionSubgraph(parsed, helperFn, {
      graphId: nestedIds.childGraphId,
      ownerNodeId: isLegacyRootPromotion ? "gsa.initial.generate_initial_areas" : nestedIds.callNodeId,
      nodePrefix: nestedIds.childNodePrefix,
      importantCalls: parsedArgs.importantCalls,
      expandedSymbol: isLegacyRootPromotion ? legacyExpandedSymbol : parsedArgs.expand,
      summary: parsedArgs.summary,
    });

    const existingGraph = normalizeGraph(JSON.parse(readFileSync(graphPath, "utf8")));
    const promotionOptions = isLegacyRootPromotion
      ? {
          expandedSymbol: legacyExpandedSymbol,
          sourceNodeId: "gsa.initial.move_bounds",
          prepareNodeId: "gsa.initial.prepare_move_bounds",
          callNodeId: "gsa.initial.generate_initial_areas",
          childGraph,
          callRange: legacyCall ?? {
            lineStart: parentFn.lineStart,
            lineEnd: parentFn.lineStart,
            startIndex: parentFn.startIndex,
            endIndex: parentFn.startIndex,
          },
          metadataMap: parsedArgs.metadataMap,
        }
      : undefined;
    let merge:
      | ReturnType<typeof promoteNestedCallExpansion>
      | ReturnType<typeof replaceExistingChildGraph>
      | ReturnType<typeof promoteCallExpansion>;
    try {
      merge = parsedArgs.parentGraph
        ? promoteNestedCallExpansion(existingGraph, {
            parsed,
            parentFunction: parentFn,
            parentGraphId: parsedArgs.parentGraph,
            expandedSymbol: parsedArgs.expand,
            childGraph,
            containingNodeId: parsedArgs.containingNode,
          })
        : parsedArgs.mode === "replace-child"
          ? replaceExistingChildGraph(existingGraph, promotionOptions!)
          : promoteCallExpansion(existingGraph, promotionOptions!);
    } catch (error) {
      console.error(error instanceof Error ? error.message : String(error));
      return 1;
    }
    if (merge.conflicts.length > 0) {
      console.error(merge.conflicts.join("\n"));
      return 4;
    }

    const validation = validateGraph(merge.graph);
    if (validation.errors.length > 0) {
      error("graph", "generated graph validation failed", validation.errors.join("; "));
      return 1;
    }

    if (parsedArgs.dryRun) {
      console.log(
        JSON.stringify(
          {
            planned: {
              mode: parsedArgs.mode,
              sourceNodeId: promotionOptions?.sourceNodeId,
              childGraphId: childGraph.id,
              rootNodeAdditions:
                parsedArgs.mode === "promote-call" && promotionOptions
                  ? [promotionOptions.prepareNodeId, promotionOptions.callNodeId]
                  : [],
              childNodes: childGraph.nodes.map((node) => node.id),
              childEdges: childGraph.edges.map((edge) => edge.id),
            },
            notes: merge.notes,
            warnings: [...parsed.warnings, ...validation.warnings],
          },
          null,
          2,
        ),
      );
      return 0;
    }
    if (!writeWithLock(graphPath, merge.graph)) {
      error("merge", "graph lock already exists", `${graphPath}.lock`);
      return 4;
    }
    if (!parsedArgs.noEmit) {
      mkdirSync(outDir, { recursive: true });
      return emitViewer(graphPath, outDir);
    }
    return 0;
  } catch (exception) {
    const message = exception instanceof Error ? exception.message : String(exception);
    if (message.includes("ERROR [source]")) {
      error("source", message.replace(/^ERROR \[source\]:\s*/, ""), sourcePath);
      return 2;
    }
    if (message.includes("ERROR [parser]")) {
      error("parser", message.replace(/^ERROR \[parser\]:\s*/, ""), sourcePath);
      return 5;
    }
    error("extract", message, sourcePath);
    return message.includes("source file not found") ? 2 : 5;
  }
}
