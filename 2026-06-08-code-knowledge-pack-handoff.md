# Code Knowledge Pack Handoff

Date: 2026-06-08

This document is a local handoff note for moving the current `code-knowledge-pack` work into a new folder and continuing it in a new Codex session.

## New Project Goal

The new folder/project should continue this work as a general-purpose local knowledge-base plugin.

The goal is not just to document OrcaSlicer's `generate_support_areas`. The goal is to build a reusable plugin/framework that can analyze code from different projects and different entry functions, then generate local documentation that can be used in Obsidian and NotebookLM.

Target workflow:

1. A user chooses a project and an entry function.
2. The plugin analyzes the entry function, its internal phases, and its recursive call graph.
3. The plugin generates local Markdown knowledge packs with source-grounded references.
4. The user imports the output into Obsidian or NotebookLM.
5. The generated knowledge base helps the user ask questions, browse relationships, inspect source locations, and understand the implementation without repeatedly returning to Codex for every unexplored function.

The existing OrcaSlicer `generate_support_areas` pack should be treated as the first real-world sample and regression fixture, not as the product boundary.

## Current Status

The current implementation is a standalone Codex plugin/local framework:

```text
tools/code-knowledge-pack
```

It is separate from the HTML graph viewer plugin:

```text
tools/code-flow-graph
```

The plugin version is currently:

```text
0.1.0
```

The plugin is registered through:

```text
tools/code-knowledge-pack/.codex-plugin/plugin.json
```

The npm package is:

```text
tools/code-knowledge-pack/package.json
```

Its current purpose is to generate Markdown knowledge packs for code understanding tools such as Obsidian and NotebookLM. The next project should evolve this into a reusable knowledge-pack generator for arbitrary repositories, languages, and entry points.

## What It Can Do Now

The v0.1 plugin can:

- Analyze an entry C++ function from configured source files.
- Generate an Obsidian-friendly Markdown folder.
- Generate a NotebookLM-friendly source bundle.
- Emit function pages with source file and line ranges.
- Emit phase pages for selected statement-level blocks.
- Emit call-tree, execution-flow, data-flow, glossary, unresolved-calls, manifest, and validation-report files.
- Record parser limitations and unresolved calls explicitly.
- Validate generated packs.

The current implementation is conservative. It uses Tree-sitter plus fallback source scanning. It does not yet provide full Clang-level C++ semantic resolution.

## Current Sample Pack

The current sample output is:

```text
docs/Support/knowledge-packs/generate-support-areas
```

Important files:

```text
docs/Support/knowledge-packs/generate-support-areas/index.md
docs/Support/knowledge-packs/generate-support-areas/call-tree.md
docs/Support/knowledge-packs/generate-support-areas/execution-flow.md
docs/Support/knowledge-packs/generate-support-areas/data-flow.md
docs/Support/knowledge-packs/generate-support-areas/unresolved-calls.md
docs/Support/knowledge-packs/generate-support-areas/manifest.json
docs/Support/knowledge-packs/generate-support-areas/validation-report.json
docs/Support/knowledge-packs/generate-support-areas/functions
docs/Support/knowledge-packs/generate-support-areas/phases
docs/Support/knowledge-packs/generate-support-areas/concepts
docs/Support/knowledge-packs/generate-support-areas/notebooklm-source-bundle
```

NotebookLM should use only this subfolder:

```text
docs/Support/knowledge-packs/generate-support-areas/notebooklm-source-bundle
```

Obsidian can open this folder directly as a vault:

```text
docs/Support/knowledge-packs/generate-support-areas
```

## Commands

Run these from:

```text
tools/code-knowledge-pack
```

Install dependencies:

```powershell
npm.cmd install
```

Run the extraction spike:

```powershell
npm.cmd run spike -- --config ../../docs/Support/knowledge-packs/generate-support-areas/knowledge-pack.config.json
```

Generate the sample pack:

```powershell
npm.cmd run generate -- --config ../../docs/Support/knowledge-packs/generate-support-areas/knowledge-pack.config.json
```

Validate the sample pack:

```powershell
npm.cmd run validate -- --out ../../docs/Support/knowledge-packs/generate-support-areas
```

Run plugin checks:

```powershell
npm.cmd test
npm.cmd run typecheck
npm.cmd run format:check
```

The existing HTML graph plugin regression command is separate:

```powershell
cd ../code-flow-graph
npm.cmd test
```

## Files To Copy To A New Folder

For a clean continuation in a new folder focused on the general knowledge-base plugin, copy at least:

```text
tools/code-knowledge-pack
docs/Support/knowledge-packs/generate-support-areas
docs/superpowers/plans/2026-06-05-code-knowledge-pack-v0.1.md
docs/superpowers/plans/2026-06-08-code-knowledge-pack-handoff.md
```

If the new folder should also preserve the previous HTML graph work, copy:

```text
tools/code-flow-graph
docs/Support/generated/generate-support-areas
docs/superpowers/plans/2026-06-04-code-flow-graph-plugin.md
docs/superpowers/plans/2026-06-05-code-flow-graph-v0.2-recursive-expansion.md
docs/superpowers/plans/2026-06-05-code-flow-graph-v0.3-callsite-promotion.md
```

If the new folder should be independent from the old HTML viewer, keep only `tools/code-knowledge-pack` and the knowledge-pack docs. This is the recommended direction for the new project.

## Known Limitations

Current v0.1 limitations:

- No Clang/compile_commands semantic analyzer yet.
- Complex C++ calls, overloads, templates, member calls, macros, and cross-translation-unit resolution can remain unresolved.
- Tree-sitter parsing of large OrcaSlicer C++ support files may fall back to source scanning.
- Generated natural-language summaries are structural and conservative, not deep semantic explanations.
- There is no incremental regeneration yet.
- There is no shared `code-analysis-core` package yet; `code-knowledge-pack` temporarily imports extraction logic from `tools/code-flow-graph/src/extract`.

For the current `generate_support_areas` sample, unresolved calls are expected and should be treated as first-class output, not as hidden failure.

## Suggested Next Version

The next useful version should be `v0.2`.

Recommended v0.2 goals:

- Extract a shared `tools/code-analysis-core` package so both `code-flow-graph` and `code-knowledge-pack` reuse the same analyzer layer.
- Add a Clang/compile_commands-backed resolver when `compile_commands.json` is available.
- Keep Tree-sitter/source-scan as fallback.
- Make project configuration generic, so users can point the plugin at another repository, another language adapter, and another entry symbol without hardcoding OrcaSlicer paths.
- Add configurable expansion policies:
  - max depth
  - include/exclude symbol patterns
  - include headers
  - unresolved-call threshold warnings
- Improve NotebookLM bundle partitioning for larger projects.
- Improve Obsidian backlinks and graph metadata.
- Add incremental regeneration based on config hash, source hash, and function span hash.
- Add explicit quality metrics in `validation-report.json`.
- Keep `generate_support_areas` as a regression fixture for real C++ scale and complexity.

Recommended v0.3 goals:

- Add richer semantic summaries.
- Add symbol disambiguation for overloads and member functions.
- Add call-site-level explanations.
- Add configurable phase extraction policies.
- Add optional integration with the HTML graph plugin as an alternate renderer, without making either plugin depend on the other.

## New Session Prompt

Paste the following prompt into the new Codex session:

```text
You will continue implementing a general-purpose local code knowledge-base plugin.

The goal of the new project is not only to document OrcaSlicer's `generate_support_areas`. The goal is to improve a reusable plugin/framework: given a project and an entry function, the plugin should understand code, extract recursive call relationships and function-internal phases, then generate local Markdown documentation for Obsidian and NotebookLM.

The migrated folder should include this standalone plugin:

tools/code-knowledge-pack

It is Codex plugin/local framework v0.1.0. It generates Markdown knowledge packs from entry functions. It is separate from the HTML graph viewer plugin `tools/code-flow-graph`, although v0.1 may temporarily reuse extractor logic from `tools/code-flow-graph/src/extract`.

Product goals:

1. Support other repositories and other entry functions, not hardcoded OrcaSlicer paths.
2. Generate source-grounded local knowledge-base documents.
3. Produce Obsidian-friendly bidirectional-link Markdown.
4. Produce NotebookLM-friendly source bundles.
5. Preserve source file/line ranges, unresolved calls, parser limitations, confidence/quality signals, and audit metadata.
6. Improve C++ semantic resolution over time while keeping conservative fallback behavior.

Current OrcaSlicer sample output:

docs/Support/knowledge-packs/generate-support-areas

The sample entry function is `generate_support_areas`. Treat this sample as the first real-world regression fixture, not as the product boundary. Obsidian should open the whole `generate-support-areas` folder as a vault. NotebookLM should import only the `notebooklm-source-bundle` subfolder.

Read these files first:

docs/superpowers/plans/2026-06-05-code-knowledge-pack-v0.1.md
docs/superpowers/plans/2026-06-08-code-knowledge-pack-handoff.md
tools/code-knowledge-pack/README.md
tools/code-knowledge-pack/package.json
tools/code-knowledge-pack/.codex-plugin/plugin.json
docs/Support/knowledge-packs/generate-support-areas/manifest.json
docs/Support/knowledge-packs/generate-support-areas/validation-report.json

Current v0.1 has completed:

- entry function analysis
- configured-source call extraction
- function Markdown pages
- phase Markdown pages
- call-tree / execution-flow / data-flow / glossary / unresolved-calls
- NotebookLM source bundle
- manifest and validation report
- plugin metadata and skill registration

Current limitations:

- No Clang/compile_commands semantic analyzer yet.
- C++ overload/template/member/macro/cross-TU calls may remain unresolved.
- Large-file Tree-sitter parse may fall back to source scanning.
- No incremental regeneration yet.
- No extracted shared `tools/code-analysis-core` yet.

Do not mix this work with the `tools/code-flow-graph` HTML viewer. Unless shared lower-level extraction logic is explicitly needed, keep `code-knowledge-pack` independent. The new project should focus on the general Markdown knowledge-pack plugin, not on expanding the HTML viewer.

If continuing implementation, prioritize v0.2:

1. Inspect the current worktree first. Do not overwrite user changes.
2. Run existing verification:
   cd tools/code-knowledge-pack
   npm.cmd test
   npm.cmd run typecheck
   npm.cmd run format:check
   npm.cmd run validate -- --out ../../docs/Support/knowledge-packs/generate-support-areas
3. Make configuration generic for other projects, languages, and entry symbols.
4. When implementing shared analyzer/core or a Clang resolver, keep Tree-sitter/source-scan fallback.
5. Keep outputs Obsidian and NotebookLM friendly. All source paths should use repo-relative POSIX paths.
6. After changes, regenerate and validate the `generate-support-areas` knowledge pack as a regression sample.

The user goal is to turn this plugin into a reusable framework: it should support OrcaSlicer's `generate_support_areas` and also other projects and other entry functions, generating complete, queryable code knowledge packs that can be imported into Obsidian and NotebookLM.
```

## Handoff Checklist

Before continuing in a new folder:

- Confirm `tools/code-knowledge-pack/package.json` still shows version `0.1.0`.
- Confirm `docs/Support/knowledge-packs/generate-support-areas/index.md` exists.
- Confirm `docs/Support/knowledge-packs/generate-support-areas/notebooklm-source-bundle` exists.
- Run `npm.cmd test` from `tools/code-knowledge-pack`.
- Run `npm.cmd run validate -- --out ../../docs/Support/knowledge-packs/generate-support-areas`.
- Treat unresolved calls as known v0.1 limitation unless a new requirement says to improve semantic resolution.
