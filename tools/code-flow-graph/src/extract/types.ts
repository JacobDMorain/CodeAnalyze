import type { CodeFlowNode, CodeFlowSubgraph } from "../schema";

export interface SourceRange {
  lineStart: number;
  lineEnd: number;
  startIndex: number;
  endIndex: number;
}

export interface ParsedFunction extends SourceRange {
  name: string;
  file: string;
  signature: string;
  bodyStartLine: number;
  bodyEndLine: number;
  source: string;
  bodySource: string;
  statements: ParsedStatement[];
}

export interface ParsedStatement extends SourceRange {
  type: string;
  text: string;
  calls: ParsedCall[];
  hasError: boolean;
}

export interface ParsedCall extends SourceRange {
  name: string;
  text: string;
  receiver?: string;
  arguments?: string[];
  qualifiedName?: string;
}

export interface ParsedCppFile {
  sourcePath: string;
  relativeFile: string;
  source: string;
  functions: ParsedFunction[];
  warnings: string[];
  findCall: (fn: ParsedFunction, callee: string) => ParsedCall | undefined;
  findAllCalls: (fn: ParsedFunction, callee: string) => ParsedCall[];
}

export interface SlicerOptions {
  graphId: string;
  ownerNodeId: string;
  nodePrefix: string;
  importantCalls: Set<string>;
  expandedSymbol: string;
  summary: "deterministic" | "llm" | "none";
  domainReceivers?: Set<string>;
}

export interface PromotionOptions {
  expandedSymbol: string;
  sourceNodeId: string;
  prepareNodeId: string;
  callNodeId: string;
  childGraph: CodeFlowSubgraph;
  callRange: SourceRange;
  metadataMap?: Record<string, "prepare" | "call" | "both">;
}

export interface LocatedCall {
  call: ParsedCall;
  containingStatement: ParsedStatement;
  containingNode: CodeFlowNode;
  parentSubgraph: CodeFlowSubgraph;
  parentFunction: ParsedFunction;
}

export interface NestedPromotionOptions {
  parsed: ParsedCppFile;
  parentFunction: ParsedFunction;
  parentGraphId: string;
  expandedSymbol: string;
  childGraph: CodeFlowSubgraph;
  containingNodeId?: string;
}
