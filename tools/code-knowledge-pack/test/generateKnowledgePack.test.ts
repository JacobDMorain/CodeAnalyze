import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { generateKnowledgePack } from "../src/generateKnowledgePack";
import { renderKnowledgePack } from "../src/renderers/renderKnowledgePack";
import { validateRenderedPack } from "../src/validators/validateRenderedPack";

const repoRoot = resolve(".");

describe("generateKnowledgePack", () => {
  it("generates function docs, NotebookLM bundle, manifest, and validation report from a C++ entry", async () => {
    const outDir = mkdtempSync(join(tmpdir(), "ckp-"));
    try {
      const pack = await generateKnowledgePack({
        repoRoot,
        language: "cpp",
        entry: {
          symbol: "entry",
          source: "test/fixtures/cpp/simple_entry.cpp",
        },
        includeSources: [],
        output: {
          root: outDir,
          formats: ["obsidian", "notebooklm"],
        },
        recursion: {
          maxDepth: 2,
          maxFunctions: 20,
          includeExternalCalls: true,
        },
      });
      const rendered = await renderKnowledgePack(pack, outDir);
      const report = await validateRenderedPack(outDir);

      expect(rendered.files.map((file) => file.path)).toContain("index.md");
      expect(rendered.files.map((file) => file.path)).toContain("functions/entry.md");
      expect(rendered.files.map((file) => file.path)).toContain("phases/entry.if_statement.l15.md");
      expect(rendered.files.map((file) => file.path)).toContain("notebooklm-source-bundle/00-overview.md");
      expect(report.passed).toBe(true);

      const entryDoc = readFileSync(join(outDir, "functions", "entry.md"), "utf8");
      expect(entryDoc).toContain("[[helper]]");
      expect(entryDoc).toContain("test/fixtures/cpp/simple_entry.cpp");
    } finally {
      rmSync(outDir, { recursive: true, force: true });
    }
  });

  it("matches the small fixture index golden file", async () => {
    const outDir = mkdtempSync(join(tmpdir(), "ckp-golden-"));
    try {
      const pack = await generateKnowledgePack({
        repoRoot,
        language: "cpp",
        entry: {
          symbol: "entry",
          source: "test/fixtures/cpp/simple_entry.cpp",
        },
        output: {
          root: outDir,
          formats: ["obsidian"],
        },
      });
      await renderKnowledgePack(pack, outDir);

      expect(readFileSync(join(outDir, "index.md"), "utf8").trim()).toBe(
        readFileSync(resolve("test/golden/simple_entry/index.md"), "utf8").trim(),
      );
    } finally {
      rmSync(outDir, { recursive: true, force: true });
    }
  });

  it("renders configured concept seed pages and validates NotebookLM size limits", async () => {
    const outDir = mkdtempSync(join(tmpdir(), "ckp-concepts-"));
    try {
      const pack = await generateKnowledgePack({
        repoRoot,
        language: "cpp",
        entry: {
          symbol: "entry",
          source: "test/fixtures/cpp/simple_entry.cpp",
        },
        output: {
          root: outDir,
          formats: ["obsidian", "notebooklm"],
        },
        concepts: {
          support_layers: {
            title: "Support Layers",
            tags: ["support-generation"],
          },
        },
        notebookLm: {
          maxFiles: 20,
          maxFileBytes: 512000,
          maxTotalBytes: 5242880,
          mergeStrategy: "by-depth-then-source-file",
          groupByDepth: [[0, 1], [2], [3, "max"]],
        },
      });
      const rendered = await renderKnowledgePack(pack, outDir);
      const report = await validateRenderedPack(outDir);

      expect(rendered.files.map((file) => file.path)).toContain("concepts/support_layers.md");
      expect(rendered.files.map((file) => file.path)).toContain("glossary.md");
      expect(report.passed).toBe(true);
    } finally {
      rmSync(outDir, { recursive: true, force: true });
    }
  });
});
