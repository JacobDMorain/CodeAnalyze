import type { CodeFlowNode, CodeFlowSubgraph } from "../schema";
import type { LocatedCall, ParsedCppFile, ParsedFunction } from "./types";

export interface LocateCallInput {
  parsed: ParsedCppFile;
  parentFunction: ParsedFunction;
  parentSubgraph: CodeFlowSubgraph;
  expandedSymbol: string;
  containingNodeId?: string;
}

function containsByCharacterRange(node: CodeFlowNode, call: LocatedCall["call"]): boolean {
  return (
    typeof node.startIndex === "number" &&
    typeof node.endIndex === "number" &&
    node.startIndex <= call.startIndex &&
    call.endIndex <= node.endIndex
  );
}

function containsByLineRange(node: CodeFlowNode, call: LocatedCall["call"]): boolean {
  return node.lineStart <= call.lineStart && call.lineEnd <= node.lineEnd;
}

export function locateCallInSubgraph(input: LocateCallInput): LocatedCall {
  const matches = locateAllCallsInSubgraph(input);
  if (matches.length === 0) {
    const callSites = input.parentFunction.statements.flatMap((statement) =>
      statement.calls.filter((call) => call.name === input.expandedSymbol),
    );
    if (callSites.length === 0) {
      throw new Error(
        `ERROR [symbol]: expanded helper call not found in parent symbol\nContext: ${input.parentFunction.name} -> ${input.expandedSymbol}`,
      );
    }
    throw new Error(
      `ERROR [merge]: no containing graph node found for ${input.expandedSymbol}\nContext: parent graph ${input.parentSubgraph.id}`,
    );
  }

  if (matches.length > 1) {
    const candidateIds = matches
      .map((candidate) => `${candidate.containingNode.id}@${candidate.call.lineStart}`)
      .join(", ");
    throw new Error(
      `ERROR [merge]: multiple containing graph nodes found for ${input.expandedSymbol}: ${candidateIds}\nContext: parent graph ${input.parentSubgraph.id}\nHint: use --containing-node to specify which node to expand.`,
    );
  }

  return matches[0];
}

export function locateAllCallsInSubgraph(input: LocateCallInput): LocatedCall[] {
  const callSites = input.parentFunction.statements.flatMap((statement) =>
    statement.calls
      .filter((call) => call.name === input.expandedSymbol)
      .map((call) => ({
        call,
        containingStatement: statement,
      })),
  );
  if (callSites.length === 0) {
    return [];
  }

  const scopedNodes = input.parentSubgraph.nodes.filter((node) => {
    if (input.containingNodeId && node.id !== input.containingNodeId) return false;
    return node.file === input.parentFunction.file;
  });
  const matches = callSites.flatMap((site) => {
    const characterCandidates = scopedNodes.filter((node) => containsByCharacterRange(node, site.call));
    const candidates =
      characterCandidates.length > 0
        ? characterCandidates
        : scopedNodes.filter((node) => containsByLineRange(node, site.call));
    return candidates.map((node) => ({
      ...site,
      containingNode: node,
    }));
  });

  return matches
    .map((match) => ({
      call: match.call,
      containingStatement: match.containingStatement,
      containingNode: match.containingNode,
      parentSubgraph: input.parentSubgraph,
      parentFunction: input.parentFunction,
    }))
    .sort((a, b) => a.call.startIndex - b.call.startIndex);
}
