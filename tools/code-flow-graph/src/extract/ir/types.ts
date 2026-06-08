export interface SourceSpan {
  file: string;
  lineStart: number;
  lineEnd: number;
  startIndex: number;
  endIndex: number;
}

export interface SymbolRef {
  name: string;
  qualifiedName?: string;
  receiver?: string;
  kind: "free_function" | "member_function" | "constructor" | "unknown";
}

export interface FunctionDefinition {
  symbol: SymbolRef;
  span: SourceSpan;
  parameters: string[];
  returnType?: string;
}

export interface CallSite {
  idHint: string;
  callee: SymbolRef;
  callText: string;
  span: SourceSpan;
  containingStatementId: string;
  containingNodeId?: string;
  arguments: string[];
  importantReason?: string;
}

export interface FlowUnit {
  idHint: string;
  kind: "semantic_block" | "branch" | "loop" | "call" | "output";
  span: SourceSpan;
  text: string;
  calls: CallSite[];
}

export interface FunctionFlow {
  definition: FunctionDefinition;
  units: FlowUnit[];
}
