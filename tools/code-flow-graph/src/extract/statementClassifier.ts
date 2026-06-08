import type { NodeKind } from "../schema";
import type { ParsedStatement } from "./types";

export function classifyStatement(statement: ParsedStatement, important: boolean): NodeKind {
  if (important) return "call";
  if (statement.type === "if_statement" || statement.type === "switch_statement") return "branch";
  if (["for_statement", "while_statement", "do_statement", "for_range_loop"].includes(statement.type)) return "loop";
  if (statement.type === "return_statement") return "output";
  return "semantic_block";
}
