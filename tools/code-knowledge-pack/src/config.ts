import { existsSync, readFileSync } from "node:fs";
import { dirname, isAbsolute, resolve } from "node:path";
import type { KnowledgePackConfig, KnowledgePackConfigInput } from "./model";
import { normalizeRelativePath, toRepoRelative } from "./pathUtils";

function requiredString(value: unknown, field: string): string {
  if (typeof value !== "string" || value.trim().length === 0) throw new Error(`Invalid config: ${field} is required`);
  return value;
}

function unique(items: string[]): string[] {
  return Array.from(new Set(items));
}

export function normalizeConfig(input: KnowledgePackConfigInput): KnowledgePackConfig {
  const repoRoot = resolve(requiredString(input.repoRoot, "repoRoot"));
  if (input.language !== "cpp") throw new Error("Invalid config: language must be cpp");
  const entrySymbol = requiredString(input.entry?.symbol, "entry.symbol");
  const entrySource = toRepoRelative(repoRoot, requiredString(input.entry?.source, "entry.source"));
  const includeSources = (input.includeSources ?? []).map((source) => toRepoRelative(repoRoot, source));
  const outputRoot = normalizeRelativePath(requiredString(input.output?.root, "output.root"));
  const formats = input.output?.formats ?? [];
  if (formats.length === 0) throw new Error("Invalid config: output.formats is required");

  return {
    repoRoot,
    language: "cpp",
    entry: {
      ...input.entry,
      symbol: entrySymbol,
      source: entrySource,
    },
    includeSources: includeSources.filter((source) => source !== entrySource),
    analysisSources: unique([entrySource, ...includeSources]),
    output: {
      root: outputRoot,
      formats,
      pathStyle: "posix-relative",
    },
    recursion: {
      maxDepth: input.recursion?.maxDepth ?? 3,
      maxFunctions: input.recursion?.maxFunctions ?? 80,
      includeExternalCalls: input.recursion?.includeExternalCalls ?? true,
    },
    importance: {
      alwaysPromote: input.importance?.alwaysPromote ?? [],
      minStatementLines: input.importance?.minStatementLines ?? 8,
      promoteCallsInsideLoops: input.importance?.promoteCallsInsideLoops ?? true,
      promoteCallsInsideBranches: input.importance?.promoteCallsInsideBranches ?? true,
    },
    phasePolicy: {
      largeFunctionLineThreshold: input.phasePolicy?.largeFunctionLineThreshold ?? 80,
      branchLineThreshold: input.phasePolicy?.branchLineThreshold ?? 15,
      loopBodyLineThreshold: input.phasePolicy?.loopBodyLineThreshold ?? 8,
      promoteLambdaBodies: input.phasePolicy?.promoteLambdaBodies ?? true,
      promoteParallelBodies: input.phasePolicy?.promoteParallelBodies ?? true,
    },
    notebookLm: {
      maxFiles: input.notebookLm?.maxFiles ?? 20,
      maxFileBytes: input.notebookLm?.maxFileBytes ?? 512000,
      maxTotalBytes: input.notebookLm?.maxTotalBytes ?? 5242880,
      mergeStrategy: input.notebookLm?.mergeStrategy ?? "by-depth-then-source-file",
      groupByDepth: input.notebookLm?.groupByDepth ?? [[0, 1], [2], [3, "max"]],
    },
    concepts: Object.fromEntries(
      Object.entries(input.concepts ?? {}).map(([key, concept]) => [
        key,
        { title: concept.title, tags: concept.tags ?? [] },
      ]),
    ),
  };
}

function isAbsoluteLike(path: string): boolean {
  return isAbsolute(path) || /^[A-Za-z]:[\\/]/.test(path);
}

function findRepoRoot(start: string): string {
  let current = resolve(start);
  while (true) {
    if (existsSync(resolve(current, "src")) && existsSync(resolve(current, "tools"))) return current;
    const parent = dirname(current);
    if (parent === current) return resolve(start);
    current = parent;
  }
}

export function readConfig(path: string): KnowledgePackConfig {
  const configPath = resolve(path);
  const configDir = dirname(configPath);
  const raw = JSON.parse(readFileSync(configPath, "utf8")) as KnowledgePackConfigInput;
  const repoRoot =
    raw.repoRoot === "."
      ? findRepoRoot(configDir)
      : isAbsoluteLike(raw.repoRoot)
        ? raw.repoRoot
        : resolve(configDir, raw.repoRoot);
  const outputRoot =
    isAbsoluteLike(raw.output.root) || /^[.][.][\\/]/.test(raw.output.root)
      ? resolve(configDir, raw.output.root)
      : resolve(repoRoot, raw.output.root);
  return normalizeConfig({
    ...raw,
    repoRoot,
    output: {
      ...raw.output,
      root: outputRoot,
    },
  });
}
