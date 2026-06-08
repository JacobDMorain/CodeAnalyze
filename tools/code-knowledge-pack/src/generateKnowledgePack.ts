import { createHash } from "node:crypto";
import { analyzeCpp } from "./languages/cpp/analyzer";
import type {
  CallSiteFact,
  KnowledgeDocument,
  KnowledgePack,
  KnowledgePackConfigInput,
  KnowledgeRelation,
  MarkdownSection,
  SymbolFact,
} from "./model";
import { normalizeConfig } from "./config";

function idFor(symbol: string): string {
  return `fn.${symbol}`;
}

function titleFor(configTitle: string): string {
  return configTitle.replace(/[_-]+/g, " ");
}

function section(title: string, body: string): MarkdownSection {
  return { title, body };
}

function stablePackId(entrySymbol: string): string {
  return entrySymbol.replace(/_/g, "-");
}

function configHash(input: unknown): string {
  return `sha256:${createHash("sha256").update(JSON.stringify(input)).digest("hex")}`;
}

export async function generateKnowledgePack(input: KnowledgePackConfigInput): Promise<KnowledgePack> {
  const config = normalizeConfig(input);
  const analysis = analyzeCpp(config);
  const symbols: SymbolFact[] = Array.from(analysis.functions.values()).map((item) => ({
    id: idFor(item.fn.name),
    symbol: item.fn.name,
    kind: "function",
    source: {
      file: item.fn.file,
      lineStart: item.fn.lineStart,
      lineEnd: item.fn.lineEnd,
      startIndex: item.fn.startIndex,
      endIndex: item.fn.endIndex,
    },
    depth: item.depth,
    isEntry: item.fn.name === config.entry.symbol,
    signature: item.fn.signature,
    calls: item.calls.map((call) => call.name),
    calledBy: Array.from(item.calledBy).sort(),
  }));
  const symbolNames = new Set(symbols.map((symbol) => symbol.symbol));
  const callSites: CallSiteFact[] = [];
  const relations: KnowledgeRelation[] = [];
  for (const item of analysis.functions.values()) {
    for (const call of item.calls) {
      const resolved = symbolNames.has(call.name);
      callSites.push({
        id: `call.${item.fn.name}.${call.name}.${call.lineStart}`,
        caller: item.fn.name,
        callee: call.name,
        text: call.text,
        source: {
          file: item.fn.file,
          lineStart: call.lineStart,
          lineEnd: call.lineEnd,
          startIndex: call.startIndex,
          endIndex: call.endIndex,
        },
        resolved,
      });
      if (resolved) relations.push({ from: item.fn.name, to: call.name, kind: "calls" });
    }
  }
  const documents: KnowledgeDocument[] = symbols.map((symbol) => {
    const calls =
      symbol.calls.length > 0
        ? symbol.calls.map((call) => (symbolNames.has(call) ? `- [[${call}]]` : `- ${call} (unresolved)`)).join("\n")
        : "- None";
    const calledBy = symbol.isEntry
      ? "- Entry function"
      : symbol.calledBy.length > 0
        ? symbol.calledBy.map((caller) => `- [[${caller}]]`).join("\n")
        : "- Not reached from expanded functions";
    const sections = [
      section("Source Location", `\`${symbol.source.file}:${symbol.source.lineStart}-${symbol.source.lineEnd}\``),
      section("Role", `${symbol.symbol} participates in the ${config.entry.symbol} call graph.`),
      section("Called By", calledBy),
      section("Calls", calls),
      section("Control Flow", "Control-flow details are extracted conservatively from source spans."),
      section("Data Flow", "Parameters, return values, output containers, and inferred notes are conservative."),
      section(
        "Unresolved Or Skipped Calls",
        analysis.unresolved
          .filter((item) => item.callSite.file === symbol.source.file)
          .map((item) => `- ${item.symbol}: ${item.reason} at ${item.callSite.file}:${item.callSite.lineStart}`)
          .join("\n") || "- None",
      ),
    ];
    return {
      id: symbol.id,
      kind: "function",
      title: symbol.symbol,
      sourceSpans: [symbol.source],
      frontmatter: {
        id: symbol.id,
        kind: "function",
        symbol: symbol.symbol,
        language: "cpp",
        file: symbol.source.file,
        lineStart: symbol.source.lineStart,
        lineEnd: symbol.source.lineEnd,
        depth: symbol.depth,
        isEntry: symbol.isEntry,
      },
      sections,
    };
  });

  for (const item of analysis.functions.values()) {
    let phaseCount = 0;
    for (const statement of item.fn.statements) {
      const isPhase =
        statement.type.includes("if") ||
        statement.type.includes("for") ||
        statement.type.includes("while") ||
        statement.type.includes("lambda");
      if (!isPhase) continue;
      phaseCount += 1;
      const phaseTitle = `${item.fn.name}.${statement.type}.l${statement.lineStart}`;
      documents.push({
        id: `phase.${phaseTitle}`,
        kind: "phase",
        title: phaseTitle,
        sourceSpans: [
          {
            file: item.fn.file,
            lineStart: statement.lineStart,
            lineEnd: statement.lineEnd,
            startIndex: statement.startIndex,
            endIndex: statement.endIndex,
          },
        ],
        frontmatter: {
          id: `phase.${phaseTitle}`,
          kind: "phase",
          owner: item.fn.name,
          file: item.fn.file,
          lineStart: statement.lineStart,
          lineEnd: statement.lineEnd,
        },
        sections: [
          section("Source Location", `\`${item.fn.file}:${statement.lineStart}-${statement.lineEnd}\``),
          section("Role", `Phase extracted from [[${item.fn.name}]] ${statement.type}.`),
          section("Calls", statement.calls.map((call) => `- ${call.name}`).join("\n") || "- None"),
        ],
      });
    }
    if (phaseCount > 10) {
      analysis.warnings.push({
        code: "over_split_phase_warning",
        message: `${item.fn.name} produced ${phaseCount} phase pages; tune phase thresholds if this is too noisy.`,
        file: item.fn.file,
        line: item.fn.lineStart,
      });
    }
  }

  for (const [id, concept] of Object.entries(config.concepts)) {
    documents.push({
      id: `concept.${id}`,
      kind: "concept",
      title: id,
      sourceSpans: [],
      frontmatter: {
        id: `concept.${id}`,
        kind: "concept",
        title: concept.title,
        tags: concept.tags,
      },
      sections: [section("Role", `${concept.title} is a configured concept seed.`)],
    });
  }

  return {
    id: stablePackId(config.entry.symbol),
    title: titleFor(config.entry.symbol),
    repoRoot: config.repoRoot,
    entrySymbol: config.entry.symbol,
    config,
    documents,
    symbols,
    callSites,
    relations,
    unresolved: analysis.unresolved,
    warnings: [...analysis.warnings, { code: "config_hash", message: configHash(input) }],
  };
}
