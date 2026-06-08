import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { KnowledgePack, RenderedFile, RenderedPack } from "../model";
import { slugifySymbol } from "../pathUtils";
import { renderDocument } from "./markdown";

function sha256(content: string): string {
  return `sha256:${createHash("sha256").update(content).digest("hex")}`;
}

function writeRenderedFile(root: string, file: RenderedFile): RenderedFile {
  const absolute = join(root, file.path);
  mkdirSync(join(absolute, ".."), { recursive: true });
  writeFileSync(absolute, file.content);
  return { ...file, sha256: sha256(file.content) };
}

function indexContent(pack: KnowledgePack): string {
  const functionLinks = pack.symbols
    .sort((a, b) => a.depth - b.depth || a.symbol.localeCompare(b.symbol))
    .map(
      (symbol) => `- [[${symbol.symbol}]] (${symbol.source.file}:${symbol.source.lineStart}-${symbol.source.lineEnd})`,
    )
    .join("\n");
  return `# ${pack.entrySymbol}\n\n## Functions\n\n${functionLinks}\n\n## Navigation\n\n- [[call-tree]]\n- [[execution-flow]]\n- [[data-flow]]\n- [[unresolved-calls]]\n`;
}

function callTreeContent(pack: KnowledgePack): string {
  const rows = pack.relations
    .filter((relation) => relation.kind === "calls")
    .map((relation) => `- [[${relation.from}]] -> [[${relation.to}]]`)
    .join("\n");
  return `# Call Tree\n\n${rows || "- No resolved calls"}\n`;
}

function unresolvedContent(pack: KnowledgePack): string {
  const rows = pack.unresolved
    .map((item) => `- ${item.symbol}: ${item.reason} at ${item.callSite.file}:${item.callSite.lineStart}`)
    .join("\n");
  return `# Unresolved Calls\n\n${rows || "- None"}\n`;
}

function glossaryContent(pack: KnowledgePack): string {
  const concepts = Object.entries(pack.config.concepts);
  if (concepts.length === 0) return "# Glossary\n\n- No configured glossary terms.\n";
  return `# Glossary\n\n${concepts.map(([id, concept]) => `- [[${id}]]: ${concept.title}`).join("\n")}\n`;
}

function notebookOverview(pack: KnowledgePack): string {
  const functions = pack.symbols
    .map((symbol) => `- ${symbol.symbol}: ${symbol.source.file}:${symbol.source.lineStart}-${symbol.source.lineEnd}`)
    .join("\n");
  return `# ${pack.entrySymbol} Knowledge Pack\n\nThis source bundle summarizes the entry-function call graph without relying on Obsidian wiki links.\n\n## Functions\n\n${functions}\n`;
}

function notebookFunctions(pack: KnowledgePack, minDepth: number, maxDepth: number): string {
  const docs = pack.documents.filter((doc) => {
    const depth = Number(doc.frontmatter.depth ?? 0);
    return depth >= minDepth && depth <= maxDepth;
  });
  return docs.map(renderDocument).join("\n\n---\n\n");
}

function notebookFunctionChunks(pack: KnowledgePack, minDepth: number, maxDepth: number, maxBytes: number): string[] {
  const docs = pack.documents.filter((doc) => {
    const depth = Number(doc.frontmatter.depth ?? 0);
    return doc.kind === "function" && depth >= minDepth && depth <= maxDepth;
  });
  const chunks: string[] = [];
  let current = "";
  for (const doc of docs) {
    const rendered = renderDocument(doc).replace(/\[\[|\]\]/g, "");
    const next = current ? `${current}\n\n---\n\n${rendered}` : rendered;
    if (current && Buffer.byteLength(next, "utf8") > maxBytes) {
      chunks.push(current);
      current = rendered;
    } else {
      current = next;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

function gitRevision(repoRoot: string): { revision: string; warning?: { code: string; message: string } } {
  try {
    const revision = execFileSync("git", ["-c", `safe.directory=${repoRoot}`, "rev-parse", "HEAD"], {
      cwd: repoRoot,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    return { revision };
  } catch {
    return {
      revision: "unknown",
      warning: {
        code: "git_revision_unknown",
        message: "git rev-parse HEAD failed; manifest gitRevision is unknown.",
      },
    };
  }
}

export async function renderKnowledgePack(pack: KnowledgePack, outDir: string): Promise<RenderedPack> {
  for (const target of [
    "functions",
    "phases",
    "concepts",
    "notebooklm-source-bundle",
    "index.md",
    "call-tree.md",
    "execution-flow.md",
    "data-flow.md",
    "unresolved-calls.md",
    "manifest.json",
    "validation-report.json",
  ]) {
    rmSync(join(outDir, target), { recursive: true, force: true });
  }
  const files: RenderedFile[] = [];
  files.push({ path: "index.md", kind: "index", content: indexContent(pack) });
  files.push({ path: "call-tree.md", kind: "call-tree", content: callTreeContent(pack) });
  files.push({
    path: "execution-flow.md",
    kind: "execution-flow",
    content: "# Execution Flow\n\nGenerated from source-grounded function order and call relations.\n",
  });
  files.push({
    path: "data-flow.md",
    kind: "data-flow",
    content: "# Data Flow\n\nThis is a conservative summary. Inferred notes must be treated as inferred.\n",
  });
  files.push({ path: "unresolved-calls.md", kind: "unresolved", content: unresolvedContent(pack) });
  files.push({ path: "glossary.md", kind: "glossary", content: glossaryContent(pack) });

  for (const document of pack.documents) {
    const source = document.sourceSpans[0];
    const directory = document.kind === "phase" ? "phases" : document.kind === "concept" ? "concepts" : "functions";
    files.push({
      path: `${directory}/${slugifySymbol(document.title)}.md`,
      kind: document.kind,
      content: renderDocument(document),
      sourceFile: source?.file,
      sourceLineRange: source ? [source.lineStart, source.lineEnd] : undefined,
    });
  }

  files.push({
    path: "notebooklm-source-bundle/00-overview.md",
    kind: "bundle",
    content: notebookOverview(pack),
  });
  files.push({
    path: "notebooklm-source-bundle/01-call-tree.md",
    kind: "bundle",
    content: callTreeContent(pack).replace(/\[\[|\]\]/g, ""),
  });
  const depthChunks = notebookFunctionChunks(pack, 0, 1, pack.config.notebookLm.maxFileBytes);
  depthChunks.forEach((content, index) => {
    files.push({
      path:
        depthChunks.length === 1
          ? "notebooklm-source-bundle/02-functions-depth0-1.md"
          : `notebooklm-source-bundle/02-functions-depth0-1-part${index + 1}.md`,
      kind: "bundle",
      content,
    });
  });
  files.push({
    path: "notebooklm-source-bundle/unresolved-calls.md",
    kind: "bundle",
    content: unresolvedContent(pack),
  });

  const renderedFiles = files.map((file) => writeRenderedFile(outDir, file));
  const revision = gitRevision(pack.repoRoot);
  const manifest = {
    version: "0.1.0",
    packId: pack.id,
    entrySymbol: pack.entrySymbol,
    repoRoot: ".",
    gitRevision: revision.revision,
    configHash: pack.warnings.find((warning) => warning.code === "config_hash")?.message ?? "sha256:unknown",
    generatedAt: new Date().toISOString(),
    pathStyle: "posix-relative",
    notebookLm: {
      maxFiles: pack.config.notebookLm.maxFiles,
      maxFileBytes: pack.config.notebookLm.maxFileBytes,
      maxTotalBytes: pack.config.notebookLm.maxTotalBytes,
    },
    files: renderedFiles.map(({ path, kind, sha256, sourceFile, sourceLineRange }) => ({
      path,
      kind,
      sha256,
      ...(sourceFile ? { sourceFile } : {}),
      ...(sourceLineRange ? { sourceLineRange } : {}),
    })),
    warnings: [
      ...pack.warnings.filter((warning) => warning.code !== "config_hash"),
      ...(revision.warning ? [revision.warning] : []),
    ],
  };
  const manifestContent = `${JSON.stringify(manifest, null, 2)}\n`;
  const manifestFile = writeRenderedFile(outDir, {
    path: "manifest.json",
    kind: "manifest",
    content: manifestContent,
  });
  return { files: [...renderedFiles, manifestFile] };
}
