import { mkdirSync, writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { validateRenderedPack } from "../src/validators/validateRenderedPack";

describe("validateRenderedPack", () => {
  it("fails broken wiki links and reports validation schema fields", async () => {
    const outDir = mkdtempSync(join(tmpdir(), "ckp-invalid-"));
    try {
      mkdirSync(join(outDir, "functions"), { recursive: true });
      writeFileSync(
        join(outDir, "manifest.json"),
        JSON.stringify({
          version: "0.1.0",
          packId: "broken",
          entrySymbol: "entry",
          repoRoot: ".",
          gitRevision: "unknown",
          configHash: "sha256:test",
          generatedAt: "2026-06-05T00:00:00.000Z",
          pathStyle: "posix-relative",
          files: [{ path: "functions/entry.md", kind: "function", sha256: "sha256:test" }],
          warnings: [],
        }),
      );
      writeFileSync(join(outDir, "functions", "entry.md"), "# Entry\n\n[[missing_target]]\n");

      const report = await validateRenderedPack(outDir);

      expect(report.passed).toBe(false);
      expect(report.manifestPath).toBe("manifest.json");
      expect(report.errors[0]?.code).toBe("broken_link");
    } finally {
      rmSync(outDir, { recursive: true, force: true });
    }
  });

  it("fails NotebookLM bundles that exceed configured limits", async () => {
    const outDir = mkdtempSync(join(tmpdir(), "ckp-large-bundle-"));
    try {
      mkdirSync(join(outDir, "notebooklm-source-bundle"), { recursive: true });
      writeFileSync(
        join(outDir, "manifest.json"),
        JSON.stringify({
          version: "0.1.0",
          packId: "large",
          entrySymbol: "entry",
          repoRoot: ".",
          gitRevision: "0123456789abcdef0123456789abcdef01234567",
          configHash: "sha256:test",
          generatedAt: "2026-06-05T00:00:00.000Z",
          pathStyle: "posix-relative",
          notebookLm: { maxFiles: 1, maxFileBytes: 10, maxTotalBytes: 10 },
          files: [{ path: "notebooklm-source-bundle/00-overview.md", kind: "bundle", sha256: "sha256:test" }],
          warnings: [],
        }),
      );
      writeFileSync(join(outDir, "notebooklm-source-bundle", "00-overview.md"), "# Overview\n\nToo large\n");

      const report = await validateRenderedPack(outDir);

      expect(report.passed).toBe(false);
      expect(report.errors.some((error) => error.code === "notebooklm_file_too_large")).toBe(true);
    } finally {
      rmSync(outDir, { recursive: true, force: true });
    }
  });

  it("fails manifest hash mismatches and missing frontmatter fields", async () => {
    const outDir = mkdtempSync(join(tmpdir(), "ckp-hash-"));
    try {
      mkdirSync(join(outDir, "functions"), { recursive: true });
      writeFileSync(
        join(outDir, "manifest.json"),
        JSON.stringify({
          version: "0.1.0",
          packId: "hash",
          entrySymbol: "entry",
          repoRoot: ".",
          gitRevision: "0123456789abcdef0123456789abcdef01234567",
          configHash: "sha256:test",
          generatedAt: "2026-06-05T00:00:00.000Z",
          pathStyle: "posix-relative",
          files: [
            {
              path: "functions/entry.md",
              kind: "function",
              sha256: "sha256:wrong",
              sourceFile: "test/fixtures/cpp/simple_entry.cpp",
              sourceLineRange: [1, 3],
            },
          ],
          warnings: [],
        }),
      );
      writeFileSync(join(outDir, "functions", "entry.md"), "# Entry\n\nNo frontmatter\n");

      const report = await validateRenderedPack(outDir);

      expect(report.passed).toBe(false);
      expect(report.errors.some((error) => error.code === "manifest_hash_mismatch")).toBe(true);
      expect(report.errors.some((error) => error.code === "missing_frontmatter")).toBe(true);
    } finally {
      rmSync(outDir, { recursive: true, force: true });
    }
  });
});
