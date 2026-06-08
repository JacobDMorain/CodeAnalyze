import type { ParsedCall } from "./types";

export interface ImportanceContext {
  expandedSymbol?: string;
  autoPromoteCalls?: Set<string>;
  sameFileFunctions?: Set<string>;
  domainReceivers?: Set<string>;
}

export function isImportantCall(call: Pick<ParsedCall, "name" | "receiver">, context: ImportanceContext): boolean {
  if (call.name === context.expandedSymbol) return true;
  if (context.autoPromoteCalls?.has(call.name)) return true;
  if (context.sameFileFunctions?.has(call.name)) return true;
  if (call.receiver && context.domainReceivers?.has(call.receiver)) return true;
  return false;
}

export function importantRank(
  call: Pick<ParsedCall, "name" | "receiver" | "startIndex">,
  context: ImportanceContext,
): number {
  if (call.name === context.expandedSymbol) return 4;
  if (context.autoPromoteCalls?.has(call.name)) return 3;
  if (context.sameFileFunctions?.has(call.name)) return 2;
  if (call.receiver && context.domainReceivers?.has(call.receiver)) return 1;
  return 0;
}
