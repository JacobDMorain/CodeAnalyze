import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import type { ValidationIssue, ValidationReport } from "../model";

function walkMarkdown(root: string, dir = root): string[] {
  const entries = readdirSync(dir, { withFileTypes: true });
  return entries.flatMap((entry) => {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) return walkMarkdown(root, full);
    if (entry.isFile() && entry.name.endsWith(".md")) return [full.slice(root.length + 1).replace(/\\/g, "/")];
    return [];
  });
}

function knownTargets(markdownFiles: string[]): Set<string> {
  const targets = new Set<string>();
  for (const file of markdownFiles) {
    const base = file.replace(/\.md$/, "").split("/").at(-1);
    if (base) targets.add(base);
  }
  return targets;
}

export async function validateRenderedPack(outDir: string): Promise<ValidationReport> {
  const manifestPath = join(outDir, "manifest.json");
  const errors: ValidationIssue[] = [];
  const warnings: ValidationIssue[] = [];
  if (!existsSync(manifestPath)) {
    errors.push({ code: "missing_manifest", message: "manifest.json is missing", severity: "error" });
  }
  const markdownFiles = existsSync(outDir) ? walkMarkdown(outDir) : [];
  const targets = knownTargets(markdownFiles);
  const linkPattern = /\[\[([^\]]+)\]\]/g;
  for (const file of markdownFiles) {
    const content = readFileSync(join(outDir, file), "utf8");
    let match: RegExpExecArray | null;
    while ((match = linkPattern.exec(content))) {
      const target = match[1].split("|")[0].split("#")[0];
      if (!targets.has(target)) {
        errors.push({
          code: "broken_link",
          message: `Missing target [[${target}]]`,
          file,
          severity: "error",
        });
      }
    }
  }
  if (existsSync(manifestPath)) {
    const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as {
      gitRevision?: string;
      files?: Array<{
        path: string;
        kind?: string;
        sha256?: string;
        sourceFile?: string;
        sourceLineRange?: [number, number];
      }>;
      notebookLm?: { maxFiles?: number; maxFileBytes?: number; maxTotalBytes?: number };
    };
    if (manifest.gitRevision === "unknown") {
      warnings.push({
        code: "git_revision_unknown",
        message: "git rev-parse HEAD failed; manifest gitRevision is unknown.",
        severity: "warning",
      });
    }
    for (const file of manifest.files ?? []) {
      const absolute = join(outDir, file.path);
      if (!existsSync(absolute)) {
        errors.push({
          code: "manifest_file_missing",
          message: `${file.path} is listed in manifest but missing from output.`,
          file: file.path,
          severity: "error",
        });
        continue;
      }
      if (file.path.includes("\\") || /^[A-Za-z]:/.test(file.path)) {
        errors.push({
          code: "non_posix_manifest_path",
          message: `${file.path} is not a repository-relative POSIX path.`,
          file: file.path,
          severity: "error",
        });
      }
      if (file.sha256) {
        const actual = `sha256:${createHash("sha256").update(readFileSync(absolute)).digest("hex")}`;
        if (actual !== file.sha256) {
          errors.push({
            code: "manifest_hash_mismatch",
            message: `${file.path} hash does not match manifest.`,
            file: file.path,
            severity: "error",
          });
        }
      }
      if (file.kind === "function") {
        const content = readFileSync(absolute, "utf8");
        if (!content.startsWith("---\n")) {
          errors.push({
            code: "missing_frontmatter",
            message: `${file.path} is missing YAML frontmatter.`,
            file: file.path,
            severity: "error",
          });
        }
        if (!file.sourceFile || !file.sourceLineRange) {
          errors.push({
            code: "missing_source_span",
            message: `${file.path} is missing sourceFile or sourceLineRange in manifest.`,
            file: file.path,
            severity: "error",
          });
        } else {
          if (file.sourceFile.includes("\\") || /^[A-Za-z]:/.test(file.sourceFile)) {
            errors.push({
              code: "non_posix_source_path",
              message: `${file.sourceFile} is not a repository-relative POSIX path.`,
              file: file.path,
              severity: "error",
            });
          }
          const sourcePath = join(dirname(outDir), "..", "..", "..", file.sourceFile);
          if (!existsSync(sourcePath)) {
            warnings.push({
              code: "source_file_not_verified",
              message: `${file.sourceFile} could not be verified from output location.`,
              file: file.path,
              severity: "warning",
            });
          } else {
            const lineCount = readFileSync(sourcePath, "utf8").split(/\r?\n/).length;
            const [lineStart, lineEnd] = file.sourceLineRange;
            if (lineStart < 1 || lineEnd < lineStart || lineEnd > lineCount) {
              errors.push({
                code: "invalid_source_line_range",
                message: `${file.path} has invalid source line range ${lineStart}-${lineEnd}.`,
                file: file.path,
                severity: "error",
              });
            }
          }
        }
      }
    }
    const limits = manifest.notebookLm;
    if (limits) {
      const actualBundleFiles = markdownFiles
        .filter((file) => file.startsWith("notebooklm-source-bundle/"))
        .map((path) => ({ path, kind: "bundle" }));
      const manifestBundleFiles = (manifest.files ?? []).filter((file) =>
        file.path.startsWith("notebooklm-source-bundle/"),
      );
      const bundleFiles = actualBundleFiles.length > 0 ? actualBundleFiles : manifestBundleFiles;
      const totalBytes = bundleFiles.reduce((sum, file) => {
        const absolute = join(outDir, file.path);
        return sum + (existsSync(absolute) ? statSync(absolute).size : 0);
      }, 0);
      if (limits.maxFiles !== undefined && bundleFiles.length > limits.maxFiles) {
        errors.push({
          code: "notebooklm_too_many_files",
          message: `NotebookLM bundle has ${bundleFiles.length} files, limit is ${limits.maxFiles}.`,
          severity: "error",
        });
      }
      for (const file of bundleFiles) {
        const absolute = join(outDir, file.path);
        if (
          limits.maxFileBytes !== undefined &&
          existsSync(absolute) &&
          statSync(absolute).size > limits.maxFileBytes
        ) {
          errors.push({
            code: "notebooklm_file_too_large",
            message: `${file.path} exceeds ${limits.maxFileBytes} bytes.`,
            file: file.path,
            severity: "error",
          });
        }
      }
      if (limits.maxTotalBytes !== undefined && totalBytes > limits.maxTotalBytes) {
        errors.push({
          code: "notebooklm_bundle_too_large",
          message: `NotebookLM bundle exceeds ${limits.maxTotalBytes} bytes.`,
          severity: "error",
        });
      }
    }
  }

  const report: ValidationReport = {
    passed: errors.length === 0,
    manifestPath: "manifest.json",
    summary: {
      filesChecked: markdownFiles.length,
      errors: errors.length,
      warnings: warnings.length,
    },
    errors,
    warnings,
  };
  writeFileSync(join(outDir, "validation-report.json"), `${JSON.stringify(report, null, 2)}\n`);
  return report;
}
