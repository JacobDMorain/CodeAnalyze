import type { CodeFlowNode } from "../schema";
import type { ParsedCppFile, ParsedFunction } from "./types";

type DefinitionCandidate = {
  name: string;
  file: string;
  lineStart: number;
  lineEnd: number;
  qualifiedName?: string;
};

export type DefinitionResolution =
  | {
      status: "resolved";
      file: string;
      lineStart: number;
      lineEnd: number;
      confidence: "exact" | "unique_name_match" | "manual";
      qualifiedName?: string;
      childGraphId?: string;
      fn?: ParsedFunction;
      parsed?: ParsedCppFile;
    }
  | {
      status: "ambiguous";
      candidates: DefinitionCandidate[];
    }
  | {
      status: "unresolved";
    };

export interface ResolveSymbolInput {
  name: string;
  receiver?: string;
  file?: string;
}

export interface SymbolIndex {
  resolve: (input: ResolveSymbolInput) => DefinitionResolution;
  definitions: Array<{ fn: ParsedFunction; parsed: ParsedCppFile; qualifiedName?: string }>;
}

function qualifiedName(fn: ParsedFunction): string | undefined {
  const signatureName = fn.signature.match(/([~A-Za-z_][\w:~]*?)\s*\(/)?.[1];
  return signatureName?.includes("::") ? signatureName : undefined;
}

function candidateFor(item: { fn: ParsedFunction; qualifiedName?: string }): DefinitionCandidate {
  return {
    name: item.fn.name,
    file: item.fn.file,
    lineStart: item.fn.lineStart,
    lineEnd: item.fn.lineEnd,
    qualifiedName: item.qualifiedName,
  };
}

function resolved(
  item: { fn: ParsedFunction; parsed: ParsedCppFile; qualifiedName?: string },
  confidence: "exact" | "unique_name_match" | "manual",
): DefinitionResolution {
  return {
    status: "resolved",
    file: item.fn.file,
    lineStart: item.fn.lineStart,
    lineEnd: item.fn.lineEnd,
    confidence,
    qualifiedName: item.qualifiedName,
    fn: item.fn,
    parsed: item.parsed,
  };
}

export function buildSymbolIndex(parsedFiles: ParsedCppFile[]): SymbolIndex {
  const definitions = parsedFiles.flatMap((parsed) =>
    parsed.functions.map((fn) => ({
      fn,
      parsed,
      qualifiedName: qualifiedName(fn),
    })),
  );

  return {
    definitions,
    resolve(input) {
      const byName = definitions.filter((item) => item.fn.name === input.name);
      if (byName.length === 0) return { status: "unresolved" };

      const sameFile = input.file ? byName.filter((item) => item.fn.file === input.file) : [];
      if (sameFile.length === 1) return resolved(sameFile[0], "exact");
      if (sameFile.length > 1) return { status: "ambiguous", candidates: sameFile.map(candidateFor) };

      if (byName.length === 1) return resolved(byName[0], input.receiver ? "unique_name_match" : "exact");
      return { status: "ambiguous", candidates: byName.map(candidateFor) };
    },
  };
}
