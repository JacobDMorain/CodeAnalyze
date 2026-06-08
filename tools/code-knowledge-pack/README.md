# Code Knowledge Pack

Codex plugin v0.1.0 for generating Obsidian- and NotebookLM-ready Markdown knowledge packs from an entry function.

This plugin is independent from `tools/code-flow-graph`. It may temporarily reuse extractor modules from `tools/code-flow-graph/src/extract`, but it does not emit or modify the HTML graph viewer.

## Quick Start

Install dependencies:

```powershell
npm.cmd install
```

Run the C++ extraction spike:

```powershell
npm.cmd run spike -- --config ../../docs/Support/knowledge-packs/generate-support-areas/knowledge-pack.config.json
```

Generate the sample pack:

```powershell
npm.cmd run generate -- --config ../../docs/Support/knowledge-packs/generate-support-areas/knowledge-pack.config.json
```

Validate an output directory:

```powershell
npm.cmd run validate -- --out ../../docs/Support/knowledge-packs/generate-support-areas
```

## Output

The generated pack contains:

- `index.md`
- `call-tree.md`
- `execution-flow.md`
- `data-flow.md`
- `unresolved-calls.md`
- `functions/*.md`
- `notebooklm-source-bundle/*.md`
- `manifest.json`
- `validation-report.json`

Paths embedded in generated files are repository-relative POSIX paths.

## Current v0.1 Scope

Tier 1 is implemented: entry lookup, source spans, configured-source call extraction, function pages, unresolved-call records, NotebookLM bundle, manifest, and validation report.

The initial OrcaSlicer spike is recorded in `spike-notes/generate_support_areas.json`. It shows a high unresolved rate because Tree-sitter falls back to source scanning for the large support files. v0.1 therefore keeps semantic claims conservative and records unresolved calls explicitly.

`code-flow-graph` remains the HTML viewer plugin. `code-knowledge-pack` does not build or emit React/ELK HTML artifacts.

## Performance Notes

On the current local checkout, the small fixture tests run in under 5 seconds, and the `generate_support_areas` sample generation has been observed under the v0.1 target of 60 seconds. The exact time depends on machine, Node version, and whether the parser falls back to source scanning.

## Verification

```powershell
npm.cmd test
npm.cmd run typecheck
npm.cmd run format:check
```
