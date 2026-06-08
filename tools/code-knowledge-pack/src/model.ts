export type OutputFormat = "obsidian" | "notebooklm";

export interface EntryConfig {
  symbol: string;
  source: string;
  namespace?: string;
  signature?: string;
}

export interface KnowledgePackConfigInput {
  repoRoot: string;
  language: "cpp";
  entry: EntryConfig;
  includeSources?: string[];
  output: {
    root: string;
    formats: OutputFormat[];
    pathStyle?: "posix-relative";
  };
  recursion?: {
    maxDepth?: number;
    maxFunctions?: number;
    includeExternalCalls?: boolean;
  };
  importance?: {
    alwaysPromote?: string[];
    minStatementLines?: number;
    promoteCallsInsideLoops?: boolean;
    promoteCallsInsideBranches?: boolean;
  };
  phasePolicy?: {
    largeFunctionLineThreshold?: number;
    branchLineThreshold?: number;
    loopBodyLineThreshold?: number;
    promoteLambdaBodies?: boolean;
    promoteParallelBodies?: boolean;
  };
  notebookLm?: {
    maxFiles?: number;
    maxFileBytes?: number;
    maxTotalBytes?: number;
    mergeStrategy?: "by-depth-then-source-file";
    groupByDepth?: Array<Array<number | "max">>;
  };
  concepts?: Record<string, { title: string; tags?: string[] }>;
}

export interface KnowledgePackConfig extends Required<
  Omit<KnowledgePackConfigInput, "importance" | "phasePolicy" | "notebookLm" | "concepts">
> {
  includeSources: string[];
  analysisSources: string[];
  importance: Required<NonNullable<KnowledgePackConfigInput["importance"]>>;
  phasePolicy: Required<NonNullable<KnowledgePackConfigInput["phasePolicy"]>>;
  notebookLm: Required<NonNullable<KnowledgePackConfigInput["notebookLm"]>>;
  concepts: Record<string, { title: string; tags: string[] }>;
}

export interface SourceSpan {
  file: string;
  lineStart: number;
  lineEnd: number;
  startIndex?: number;
  endIndex?: number;
}

export type UnresolvedReason =
  | "external"
  | "macro"
  | "template_ambiguous"
  | "overload_ambiguous"
  | "definition_not_found"
  | "filtered_by_policy"
  | "depth_limit";

export interface UnresolvedCallFact {
  symbol: string;
  reason: UnresolvedReason;
  callSite: SourceSpan;
  candidateDefinitions?: string[];
  notes?: string;
}

export interface SymbolFact {
  id: string;
  symbol: string;
  kind: "function";
  source: SourceSpan;
  depth: number;
  isEntry: boolean;
  signature?: string;
  calls: string[];
  calledBy: string[];
}

export interface CallSiteFact {
  id: string;
  caller: string;
  callee: string;
  text: string;
  source: SourceSpan;
  resolved: boolean;
}

export interface KnowledgeRelation {
  from: string;
  to: string;
  kind: "calls" | "phase" | "related";
}

export interface MarkdownSection {
  title: string;
  body: string;
}

export interface KnowledgeDocument {
  id: string;
  kind: "index" | "function" | "phase" | "concept" | "bundle";
  title: string;
  sourceSpans: SourceSpan[];
  frontmatter: Record<string, unknown>;
  sections: MarkdownSection[];
}

export interface KnowledgePack {
  id: string;
  title: string;
  repoRoot: string;
  entrySymbol: string;
  config: KnowledgePackConfig;
  documents: KnowledgeDocument[];
  symbols: SymbolFact[];
  callSites: CallSiteFact[];
  relations: KnowledgeRelation[];
  unresolved: UnresolvedCallFact[];
  warnings: Array<{ code: string; message: string; file?: string; line?: number }>;
}

export interface RenderedFile {
  path: string;
  kind: string;
  content: string;
  sourceFile?: string;
  sourceLineRange?: [number, number];
  sha256?: string;
}

export interface RenderedPack {
  files: RenderedFile[];
}

export interface ValidationIssue {
  code: string;
  message: string;
  file?: string;
  line?: number;
  severity: "error" | "warning";
}

export interface ValidationReport {
  passed: boolean;
  manifestPath: string;
  summary: {
    filesChecked: number;
    errors: number;
    warnings: number;
  };
  errors: ValidationIssue[];
  warnings: ValidationIssue[];
}
