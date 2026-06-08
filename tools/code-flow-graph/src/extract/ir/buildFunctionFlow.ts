import { classifyStatement } from "../statementClassifier";
import type { ParsedCppFile, ParsedFunction, ParsedStatement, SourceRange } from "../types";
import type { CallSite, FlowUnit, FunctionFlow, SourceSpan } from "./types";

function span(file: string, range: SourceRange): SourceSpan {
  return {
    file,
    lineStart: range.lineStart,
    lineEnd: range.lineEnd,
    startIndex: range.startIndex,
    endIndex: range.endIndex,
  };
}

function flowUnitKind(statement: ParsedStatement): FlowUnit["kind"] {
  const kind = classifyStatement(statement, statement.calls.length > 0);
  if (kind === "entry" || kind === "merge" || kind === "recursive_step" || kind === "external_context") {
    return "semantic_block";
  }
  return kind;
}

export function buildFunctionFlow(input: { parsedFile: ParsedCppFile; fn: ParsedFunction }): FunctionFlow {
  const { parsedFile, fn } = input;
  return {
    definition: {
      symbol: { name: fn.name, kind: "free_function" },
      span: span(fn.file, fn),
      parameters: [],
    },
    units: fn.statements.map((statement, statementIndex) => {
      const statementId = `${fn.name}.stmt.${statementIndex + 1}`;
      const calls: CallSite[] = statement.calls.map((call, callIndex) => ({
        idHint: `${fn.name}.${call.name}.l${call.lineStart}.${callIndex + 1}`,
        callee: {
          name: call.name,
          receiver: call.receiver,
          qualifiedName: call.qualifiedName,
          kind: call.receiver ? "member_function" : "free_function",
        },
        callText: call.text,
        span: span(fn.file, call),
        containingStatementId: statementId,
        arguments: call.arguments ?? [],
      }));
      return {
        idHint: statementId,
        kind: flowUnitKind(statement),
        span: span(fn.file, statement),
        text: statement.text,
        calls,
      };
    }),
  };
}
