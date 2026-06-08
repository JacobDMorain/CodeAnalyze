# Code Knowledge Pack v0.1 Independent Plugin Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Create an independent Codex plugin, `tools/code-knowledge-pack`, that generates Obsidian- and NotebookLM-ready Markdown knowledge packs for an entry function and its recursive call graph. This plugin is separate from `tools/code-flow-graph`, but reuses the same source extraction foundation where possible.

**Non-goal:** Do not replace or rewrite the existing self-contained HTML graph viewer. `tools/code-flow-graph` remains responsible for interactive HTML flow graphs. `tools/code-knowledge-pack` produces durable Markdown/source bundles for reading, search, linking, and AI-assisted Q&A.

**Primary use case:** Given a repository root and an entry function such as `generate_support_areas`, generate a local knowledge base that explains the entry function, its important internal phases, called functions, data flow, control decisions, unresolved calls, and source locations.

---

## Product Boundary

The current HTML graph and the new knowledge pack solve different problems:

- `code-flow-graph`: interactive visual graph, React Flow viewer, ELK layout, focus/drill-down navigation, embedded `graph.json`.
- `code-knowledge-pack`: Markdown documents, Obsidian backlinks, NotebookLM import bundle, deterministic source references, recursive function explanations.

The two plugins may share source analysis code, but their outputs must stay isolated:

```text
D:\OrcaSlicer\
  tools\
    code-flow-graph\       # Existing HTML graph plugin.
    code-knowledge-pack\   # New Markdown knowledge-pack plugin.
    code-analysis-core\    # Optional shared extractor core after refactor.

  docs\
    Support\
      generated\generate-support-areas\          # Existing HTML output.
      code-flow-graphs\generate-support-areas\   # Existing graph JSON.
      knowledge-packs\generate-support-areas\    # New Markdown output.
```

v0.1 should not require a browser or local server. The generated files should be directly usable in Obsidian and uploadable/importable into NotebookLM.

---

## Mature References and How v0.1 Uses Them

- **Obsidian vault conventions:** Use plain Markdown, YAML frontmatter, `[[wiki links]]`, tags, and index notes. The plugin should not depend on Obsidian-specific runtime APIs.
- **NotebookLM source bundle pattern:** Produce fewer, larger source documents where useful, because NotebookLM works better with coherent source packs than thousands of tiny fragments.
- **Doxygen call graph baseline:** Function-level call graphs are useful but too shallow. v0.1 should include function-level calls and important intra-function phases.
- **Code Property Graph / Joern vocabulary:** Model symbols, call sites, control flow, and data references as extractable facts before rendering Markdown.
- **Understand-style code knowledge:** Every explanation must remain tied to source file and line ranges, so users can ask about a node/function name and verify it in the checkout.

---

## v0.1 Functional Requirements

1. **Generate an Obsidian-compatible knowledge pack.**
   - Output Markdown files with stable names.
   - Use YAML frontmatter for machine-readable metadata.
   - Use `[[...]]` links between related functions, phases, concepts, and unresolved calls.
   - Include an `index.md` entry point.

2. **Generate a NotebookLM-friendly source bundle.**
   - Produce a `notebooklm-source-bundle/` directory.
   - Include consolidated Markdown files that preserve source locations and relationship context.
   - Avoid relying on Obsidian-only link semantics for critical meaning.

3. **Analyze from an entry function.**
   - Accept repo root, source files or include globs, language, entry symbol, output directory, recursion depth, and importance policy.
   - Start with C++ because the current implementation already targets OrcaSlicer C++.
   - Keep language analyzer interfaces extensible.

4. **Reuse existing extractor logic without coupling to the HTML viewer.**
   - Reuse or extract the current `code-flow-graph` C++ source parsing, symbol index, call-site discovery, and source-span helpers.
   - Do not import React, React Flow, ELK, Vite, or viewer schema into the knowledge-pack renderer.

5. **Represent both function-level and sub-function-level knowledge.**
   - Function pages should include important internal phases, loops, branches, lambda bodies, and call sites.
   - Phase granularity should be finer than one function when the function is long or contains multiple independent processing steps.

6. **Explain skipped or unresolved expansion.**
   - Every unresolved call should be listed with reason codes such as `external`, `macro`, `template_ambiguous`, `definition_not_found`, `filtered_by_policy`, or `depth_limit`.
   - Users should be able to inspect why a function was not recursively documented.

7. **Stay deterministic and reviewable.**
   - Generated file names, IDs, order, and headings must be stable for the same checkout and config.
   - Source line ranges must be verified against the current checkout during generation.
   - Validation should fail on broken internal links and missing required source spans.

8. **Use portable source paths.**
   - Generated Markdown, frontmatter, manifests, and validation reports must store repository-relative POSIX paths such as `src/libslic3r/Support/TreeSupport3D.cpp`.
   - Absolute paths and Windows backslashes are allowed in CLI input, but must be normalized before rendering.
   - Validation should warn if generated content embeds a platform-specific path unless explicitly configured.

9. **Keep v0.1 data-flow conservative.**
   - v0.1 should not claim full semantic C++ data-flow analysis.
   - `data-flow.md` should summarize parameters, return values, obvious output containers, explicitly configured mutation hints, and source-grounded inferred notes.
   - Each inferred note must be marked as inferred; only parser-verified facts may be presented as certain.

---

## Proposed CLI

Initial command:

```powershell
npm.cmd run generate -- --repo D:\OrcaSlicer --entry generate_support_areas --source src/libslic3r/Support/TreeSupport3D.cpp --include-source src/libslic3r/Support/TreeSupportCommon.hpp --out docs/Support/knowledge-packs/generate-support-areas --format obsidian,notebooklm --max-depth 4
```

Config-file equivalent:

```powershell
npm.cmd run generate -- --config docs/Support/knowledge-packs/generate-support-areas/knowledge-pack.config.json
```

`--source` identifies the entry symbol's primary source file and is automatically included in the analysis scope. `--include-source` adds extra files or globs for cross-file symbol lookup; callers do not need to repeat the entry source file in `--include-source`.

Example config:

```json
{
  "repoRoot": ".",
  "language": "cpp",
  "entry": {
    "symbol": "generate_support_areas",
    "source": "src/libslic3r/Support/TreeSupport3D.cpp"
  },
  "includeSources": [
    "src/libslic3r/Support/TreeSupportCommon.hpp"
  ],
  "output": {
    "root": "docs/Support/knowledge-packs/generate-support-areas",
    "formats": ["obsidian", "notebooklm"],
    "pathStyle": "posix-relative"
  },
  "recursion": {
    "maxDepth": 4,
    "maxFunctions": 120,
    "includeExternalCalls": true
  },
  "importance": {
    "alwaysPromote": ["generate_raft_contact", "sample_overhang_area", "add_points_along_lines"],
    "minStatementLines": 8,
    "promoteCallsInsideLoops": true,
    "promoteCallsInsideBranches": true
  },
  "phasePolicy": {
    "largeFunctionLineThreshold": 80,
    "branchLineThreshold": 15,
    "loopBodyLineThreshold": 8,
    "promoteLambdaBodies": true,
    "promoteParallelBodies": true
  },
  "notebookLm": {
    "maxFiles": 20,
    "maxFileBytes": 512000,
    "maxTotalBytes": 5242880,
    "mergeStrategy": "by-depth-then-source-file",
    "groupByDepth": [[0, 1], [2], [3, "max"]]
  },
  "concepts": {
    "support_layers": {
      "title": "Support Layers",
      "tags": ["support-generation"]
    }
  }
}
```

---

## Output Structure

```text
docs/Support/knowledge-packs/generate-support-areas/
  index.md
  call-tree.md
  execution-flow.md
  data-flow.md
  unresolved-calls.md
  glossary.md
  functions/
    generate_support_areas.md
    generate_initial_areas.md
    generate_raft_contact.md
    sample_overhang_area.md
  phases/
    generate_initial_areas.parallel_for.md
    sample_overhang_area.add_points_along_lines.md
  concepts/
    support_layers.md
    collision_layers.md
    raft_contact.md
  notebooklm-source-bundle/
    00-overview.md
    01-call-tree.md
    02-functions-depth0-1.md
    03-functions-depth2.md
    04-functions-depth3-plus.md
    unresolved-calls.md
  manifest.json
  validation-report.json
```

`concepts/` is optional in v0.1. If no concepts are configured, the generator should not create the directory and generated pages must not link to missing concept pages. If concepts are configured, the generator creates only those configured seed pages. It must not invent domain concepts automatically from source identifiers. Automatic concept extraction is deferred to a later version.

### Function Page Template

Each function page should follow this structure:

```markdown
---
id: fn.generate_support_areas
kind: function
symbol: generate_support_areas
language: cpp
file: src/libslic3r/Support/TreeSupport3D.cpp
lineStart: 1234
lineEnd: 1456
depth: 0
tags:
  - support-generation
  - entry-function
---

# generate_support_areas

## Source Location

`src/libslic3r/Support/TreeSupport3D.cpp:1234-1456`

## Role

Short factual explanation of what this function contributes to the entry workflow.

## Called By

- Entry function

## Calls

- [[generate_initial_areas]]
- [[create_layer_pathing]]

## Internal Phases

- [[generate_support_areas.prepare_context]]
- [[generate_support_areas.generate_initial_areas_call]]

## Control Flow

Branch and loop explanation tied to source line ranges.

## Data Flow

Parameters, return values, obvious output containers, configured mutation hints, and inferred notes. Inferred notes must be labeled as inferred.

## Important Decisions

Condition-specific behavior and downstream effects.

## Unresolved Or Skipped Calls

Calls not expanded and the exact reason.
```

Source locations intentionally appear in both frontmatter and the Markdown body. Frontmatter is for machine-readable queries such as Obsidian Dataview or validation tooling; the body is for human reading and NotebookLM ingestion.

---

## Internal Model

The plugin should render Markdown from a tool-neutral intermediate model, not directly from parser callbacks:

```ts
interface KnowledgePack {
  id: string;
  title: string;
  repoRoot: string;
  entrySymbol: string;
  documents: KnowledgeDocument[];
  symbols: SymbolFact[];
  callSites: CallSiteFact[];
  relations: KnowledgeRelation[];
  unresolved: UnresolvedCallFact[];
}

interface KnowledgeDocument {
  id: string;
  kind: "index" | "function" | "phase" | "concept" | "bundle";
  title: string;
  sourceSpans: SourceSpan[];
  frontmatter: Record<string, unknown>;
  sections: MarkdownSection[];
}

interface UnresolvedCallFact {
  symbol: string;
  reason:
    | "external"
    | "macro"
    | "template_ambiguous"
    | "overload_ambiguous"
    | "definition_not_found"
    | "filtered_by_policy"
    | "depth_limit";
  callSite: SourceSpan;
  candidateDefinitions?: string[];
  notes?: string;
}
```

The final model is defined after the extraction spike validates what the C++ analyzer can reliably provide. The model should prefer optional fields and explicit uncertainty over pretending Tree-sitter can produce semantic facts it cannot verify.

Symbol disambiguation policy:

- Entry lookup first constrains candidates by `entry.source`.
- If `entry.namespace` or `entry.signature` is configured, those fields further narrow candidates.
- If multiple candidates remain, generation must fail for the entry symbol with `overload_ambiguous`.
- Non-entry ambiguous calls should become `UnresolvedCallFact` records with `reason: "overload_ambiguous"` and `candidateDefinitions`.
- The analyzer must not silently pick a candidate based only on first match order.

The existing `code-flow-graph` graph schema should not become the canonical model for this plugin. The knowledge model can consume CPG-lite facts and optionally link back to graph node IDs when a matching HTML graph exists.

---

## Manifest Schema

`manifest.json` is the deterministic audit record for a generated pack. Minimum shape:

```json
{
  "version": "0.1.0",
  "packId": "generate-support-areas",
  "entrySymbol": "generate_support_areas",
  "repoRoot": ".",
  "gitRevision": "0123456789abcdef0123456789abcdef01234567",
  "configHash": "sha256:<hash>",
  "generatedAt": "2026-06-05T00:00:00.000Z",
  "pathStyle": "posix-relative",
  "files": [
    {
      "path": "functions/generate_support_areas.md",
      "kind": "function",
      "sha256": "<hash>",
      "sourceFile": "src/libslic3r/Support/TreeSupport3D.cpp",
      "sourceLineRange": [1234, 1456]
    }
  ],
  "warnings": [
    {
      "code": "depth_limit",
      "message": "Some calls were not expanded because maxDepth was reached."
    }
  ]
}
```

The generator must attempt to read `git rev-parse HEAD`. If that fails, `gitRevision` may be `"unknown"`, but `validation-report.json` must include a warning; `unknown` must not be accepted silently.

`manifest.json` records generated artifact facts: paths, file kinds, content hashes, config hash, git revision, timestamp, and warnings known during generation. `validation-report.json` records validation status: pass/fail, broken links, missing source spans, path violations, and any warnings emitted by validators. The validation report should reference the file paths in `manifest.json`; it should not redefine a second artifact manifest.

`generatedAt` is allowed to vary between runs. Markdown files should not embed generation timestamps by default. Determinism checks should compare generated file lists, relative paths, content hashes after normalizing the manifest timestamp field, and sorted warning codes.

`manifest.json` is written before validation. `validation-report.json` is written after validation and may report errors against files listed in the manifest.

### Validation Report Schema

Minimum shape:

```json
{
  "passed": false,
  "manifestPath": "manifest.json",
  "summary": {
    "filesChecked": 12,
    "errors": 1,
    "warnings": 2
  },
  "errors": [
    {
      "code": "broken_link",
      "message": "Missing target [[sample_overhang_area]]",
      "file": "functions/generate_initial_areas.md",
      "line": 42,
      "severity": "error"
    }
  ],
  "warnings": [
    {
      "code": "git_revision_unknown",
      "message": "git rev-parse HEAD failed; manifest gitRevision is unknown.",
      "severity": "warning"
    }
  ]
}
```

---

## Extraction Scope Tiers

The `unresolved_rate > 40%` threshold is a warning, not an automatic scope rewrite. v0.1 should use these tiers:

- **Tier 1, always deliver:** entry function lookup, source spans, free-function calls in configured sources, clearly resolved member calls, unresolved-call records, Markdown rendering, validation, and NotebookLM bundling.
- **Tier 2, deliver when extractor quality allows:** overload narrowing, template-looking call classification, macro-wrapper classification, and additional member-call resolution.
- **Tier 3, defer:** Clang fallback, macro expansion, template instantiation, full semantic C++ data-flow, and whole-repository include discovery.

If the spike reports `unresolved_rate > 40%`, keep Tier 1 and narrow Tier 2 rather than blocking the whole v0.1 plugin.

---

## Parse Failure Policy

Tree-sitter may produce incomplete syntax trees for partial C++ inputs, and the parser process may also fail due to tool errors.

- If the entry source cannot be read or parsed enough to locate the entry symbol, generation fails with an error.
- If a non-entry source file has syntax errors or incomplete parse regions, generation continues with partial facts and records warnings.
- If the parser crashes, times out, or runs out of memory for a file, generation skips that file and records an error for that file. The final command exits non-zero if any required source failed.
- `validation-report.json` must record parse issues with file path, optional line range, severity, and reason code.
- Partial AST results must never be presented as certain semantic facts. They may produce `UnresolvedCallFact` entries.

`#include` handling in v0.1 is explicit-scope first: the analyzer parses `entry.source` plus configured `includeSources`. It may inspect include directives for diagnostics, but it does not recursively parse every included file unless those files are configured or discovered by a later analyzer enhancement.

When `compile_commands.json` is available, paths inside it must be normalized to repository-relative POSIX paths before being written into generated artifacts.

---

## Phase and Importance Policy

Phase promotion must be deterministic. v0.1 should use these priorities:

1. `alwaysPromote` symbols are promoted when their call sites are found.
2. Calls inside loops, lambda bodies, `parallel_for` bodies, or branch bodies are promoted when the matching `promoteCallsInside*` option is enabled.
3. Branch or loop bodies become phase documents when they exceed the configured line threshold.
4. Functions longer than `largeFunctionLineThreshold` are eligible for phase splitting.
5. Consecutive simple calls in a straight-line block are not promoted into separate phase documents unless listed in `alwaysPromote`.

When rules conflict, `alwaysPromote` wins. `filtered_by_policy` should be recorded for visible calls that were found but intentionally not promoted.

Phase documents are children of function documents, not replacements for function documents. A promoted call site remains visible from the function page through a `[[phase page]]` link. A phase page may describe a loop body, branch body, lambda body, or promoted call-site region, but it must not be counted as a separate function definition unless it resolves to a real symbol definition.

After generating the `generate_support_areas` sample, manually inspect phase counts and examples. If `largeFunctionLineThreshold` or other phase thresholds over-split ordinary C++ functions, adjust the sample config before publishing the pack.

Phase file names use stable dot-separated IDs: `function.region`, with nested phases as `function.region.subregion`. Region names should come from stable syntax roles or call-site symbols, not localized prose. If one function produces more than 10 phase pages, validation should emit an `over_split_phase_warning` warning so the author can tune thresholds.

---

## NotebookLM Merge Strategy

The NotebookLM bundle must be rendered from the same `KnowledgePack` model as the Obsidian output. It must not trigger a second source-analysis pass.

Default merge strategy:

1. Put overview, entry role, and navigation guidance in `00-overview.md`.
2. Put depth 0-1 functions in `02-functions-depth0-1.md`.
3. Put depth 2 functions in `03-functions-depth2.md`.
4. Put depth 3+ functions and phase summaries in additional grouped files.
5. If a grouped file exceeds `maxFileBytes`, split by source file first, then by stable symbol order.
6. Keep unresolved calls in `unresolved-calls.md` unless the bundle would exceed `maxFiles`; then append unresolved calls to the last function-notes file.

The renderer should prefer coherent, source-grounded documents over one-file-per-function fragmentation.

Depth grouping is configurable through `notebookLm.groupByDepth`; the default `[[0, 1], [2], [3, "max"]]` keeps the entry and immediate callees together while preventing deeper helpers from overwhelming the overview. `maxFiles` is a hard generation constraint: the renderer should merge groups to stay under the limit. Validation fails only if the content cannot fit within `maxFiles`, `maxFileBytes`, and `maxTotalBytes` without dropping required Tier 1 content.

---

## Shared Extractor Strategy

v0.1 should avoid duplicating source-analysis code. There are two acceptable implementation paths:

### Preferred Path: Extract `code-analysis-core`

Move reusable logic into a small shared package:

```text
tools/code-analysis-core/
  src/
    cpp/
      analyzer.ts
      callResolver.ts
      parseDiagnostics.ts
      sourceSpans.ts
      symbolIndex.ts
    model/
      facts.ts
      importancePolicy.ts
```

Then:

- `tools/code-flow-graph` depends on `code-analysis-core` for CPG-lite extraction.
- `tools/code-knowledge-pack` depends on `code-analysis-core` for the same facts.
- Viewer-specific code remains in `code-flow-graph`.

### Transitional Path: Import From `code-flow-graph/src/extract`

If the shared package refactor is too large for v0.1, `code-knowledge-pack` may temporarily import extractor modules from `tools/code-flow-graph/src/extract`.

This must be marked as technical debt in `README.md`, with a follow-up task to move those modules into `code-analysis-core`.

Recommendation: use the preferred path if implementation scope allows. The plugin boundary will be cleaner and future language analyzers will have a natural home.

### Decision Gate

Before Task 3 starts, run a short extraction refactor assessment:

- If the reusable boundary is clear, affects fewer than five files or roughly 800 lines, and the existing `code-flow-graph` tests cover the moved behavior, use `tools/code-analysis-core`.
- Otherwise use the transitional path for v0.1 and document the technical debt in `tools/code-knowledge-pack/README.md`.
- Do not combine a risky extractor refactor and the new knowledge-pack renderer in the same task.

### C++ Extraction Spike

Before full implementation, run a Tree-sitter C++ spike against real OrcaSlicer support code:

- Parse the entry source and at least one include source.
- Extract direct calls for a known function such as `generate_initial_areas` or `generate_raft_contact`.
- Check whether `compile_commands.json` exists under the configured repo/build locations and record whether it could improve macro, include path, and conditional-compilation handling.
- Record total call sites, resolved calls, unresolved calls, and unresolved reason counts.
- Treat `unresolved_rate > 40%` as a scope warning that requires either reducing v0.1 promises or adding a Clang-based fallback plan.

The spike does not need to solve macros, overloads, or template instantiation. It must make those failures visible through reason codes such as `macro`, `template_ambiguous`, `overload_ambiguous`, and `definition_not_found`.

---

## Plugin Directory

```text
tools/code-knowledge-pack/
  .codex-plugin/
    plugin.json
  skills/
    code-knowledge-pack/
      SKILL.md
  src/
    cli.ts
    config.ts
    generateKnowledgePack.ts
    model.ts
    languages/
      cpp/
        analyzer.ts
    renderers/
      obsidianRenderer.ts
      notebookLmRenderer.ts
    templates/
      functionPage.ts
      phasePage.ts
      indexPage.ts
    validators/
      linkValidator.ts
      sourceSpanValidator.ts
  test/
    fixtures/
      cpp/
        simple_entry.cpp
    golden/
      simple_entry/
        index.md
        manifest.json
    config.test.ts
    generateKnowledgePack.test.ts
    obsidianRenderer.test.ts
    notebookLmRenderer.test.ts
    validators.test.ts
  spike-notes/
  package.json
  README.md
```

---

## Implementation Plan

Task dependency summary:

```text
Task 1 -> Task 2
Task 2 -> Task 3
Task 3 -> Task 4
Task 4 -> Task 5, Task 6, Task 7, Task 8
Task 5 -> Task 8
Task 6 -> Task 8
Task 7 -> Task 8
Task 8 -> Task 9
Task 9 -> Task 10
```

### Task 1: Create Plugin Skeleton

- [ ] Add `tools/code-knowledge-pack/package.json`.
- [ ] Add `.codex-plugin/plugin.json` with plugin version `0.1.0`.
- [ ] Add `skills/code-knowledge-pack/SKILL.md`.
- [ ] Add TypeScript, Vitest, Prettier, and CLI entrypoint.
- [ ] Add `README.md` with quick-start commands.
- [ ] Document that `skills/code-knowledge-pack/SKILL.md` is for Codex agents generating or validating knowledge packs, while the CLI is the normal local user entry point.
- [ ] Reserve `src/languages/cpp/` for the initial C++ analyzer so later language analyzers have a clear extension point.
- [ ] Confirm `.codex-plugin/plugin.json` declares the Codex plugin entry point and documents `npm.cmd run generate` as the local Node CLI wrapper.

Acceptance:

- [ ] `npm.cmd install` works in `tools/code-knowledge-pack`.
- [ ] `npm.cmd test` runs an empty or skeleton test suite.
- [ ] Codex can identify the plugin and skill from the manifest.

### Task 2: Define CLI, Config, and Spike Harness

- [ ] Add config schema for repo root, entry symbol, source files, output formats, recursion, and importance policy.
- [ ] Add `phasePolicy`, `notebookLm`, `pathStyle`, and optional configured `concepts` fields.
- [ ] Add config validation tests.
- [ ] Ensure paths are stored as repository-relative POSIX paths in generated metadata.
- [ ] Add a minimal spike harness that can parse configured files and emit raw call-site observations without the final `KnowledgePack` model.

Acceptance:

- [ ] Invalid config reports actionable errors.
- [ ] Absolute source roots are accepted as input but not embedded into generated docs unless explicitly requested.
- [ ] Config tests cover `--source` auto-inclusion and `--include-source` scope expansion.
- [ ] The spike harness can run without the final model.

### Task 3: Run C++ Extraction Spike and Choose Shared Extractor Path

- [ ] Run a Tree-sitter C++ extraction spike on a small OrcaSlicer support-code slice.
- [ ] Evaluate whether available `compile_commands.json` data can improve include, macro, and conditional-compilation handling.
- [ ] Evaluate whether `#include` traversal should remain explicit-scope-only for v0.1.
- [ ] Measure parse errors, partial parse regions, and parser/tool failures separately.
- [ ] Measure total call sites, resolved call sites, unresolved call sites, and unresolved reason-code distribution.
- [ ] Assess whether `code-flow-graph/src/extract` can be moved into `tools/code-analysis-core` within the decision gate.
- [ ] Decide between `code-analysis-core` and the transitional import path before implementing renderers.

Acceptance:

- [ ] Spike results are recorded under `tools/code-knowledge-pack/spike-notes/`; `README.md` contains only the stable conclusion or a link.
- [ ] `unresolved_rate > 40%` is treated as a scope warning and reflected in implementation scope.
- [ ] The selected extractor reuse path is documented.
- [ ] Tier 1/Tier 2 scope decisions are recorded before model finalization.

### Task 4: Finalize Knowledge Model and Shared Source Analysis

- [ ] Add internal `KnowledgePack`, `KnowledgeDocument`, `SymbolFact`, `CallSiteFact`, `KnowledgeRelation`, and `UnresolvedCallFact` types based on the Task 3 spike results.
- [ ] Define `manifest.json` and `validation-report.json` schemas.
- [ ] Decide whether v0.1 uses `tools/code-analysis-core` or a temporary import from `tools/code-flow-graph/src/extract`.
- [ ] Expose C++ symbol indexing, function range lookup, call-site lookup, and source-span verification through a stable interface.
- [ ] Implement entry-symbol disambiguation by source file, optional namespace, and optional signature.
- [ ] Implement parse-failure diagnostics according to the parse failure policy.
- [ ] Add tests with small C++ fixtures covering free functions, member calls, repeated call sites, loops, branches, macro-looking calls, and ambiguous/unresolved calls.
- [ ] Add a lightweight end-to-end smoke test over `extract -> model -> render -> validate` using the small C++ fixture before starting renderer-specific work.

Acceptance:

- [ ] The knowledge-pack generator can resolve an entry function and its direct callees.
- [ ] Repeated call sites remain separate facts.
- [ ] Unresolved calls include reason codes.
- [ ] Macro or template-sensitive calls are surfaced as unresolved or ambiguous instead of silently disappearing.
- [ ] Ambiguous entry symbols fail with `overload_ambiguous` instead of choosing an arbitrary symbol.
- [ ] If the preferred `code-analysis-core` path is used, the existing `tools/code-flow-graph` tests still pass.
- [ ] Small fixture end-to-end smoke runs under the `< 5s` target.

### Task 5: Generate Function and Phase Documents

- [ ] Generate one Markdown document per expanded function.
- [ ] Generate phase documents according to the deterministic phase policy.
- [ ] Add Obsidian `[[...]]` links between functions, phases, concepts, and unresolved calls.
- [ ] Add YAML frontmatter with symbol, file, line range, depth, and tags.
- [ ] Add `isEntry: true` for the entry function instead of relying only on prose in `Called By`.
- [ ] Emit `over_split_phase_warning` when one function produces more than 10 phase pages.

Acceptance:

- [ ] `generate_support_areas` produces function pages for the entry and selected recursive callees.
- [ ] Long functions contain internal phase links.
- [ ] Each generated page includes source location and unresolved/skipped call sections.
- [ ] Two runs with the same config produce the same function/phase file list after timestamp normalization.
- [ ] Phase file names follow `function.region` or `function.region.subregion`.

### Task 6: Generate Index, Call Tree, Execution Flow, and Conservative Data Flow Docs

- [ ] Generate `index.md` as the main entry point.
- [ ] Generate `call-tree.md` with depth and caller/callee relationships.
- [ ] Generate `execution-flow.md` with branch/loop summaries.
- [ ] Generate `data-flow.md` with parameters, return values, obvious output containers, configured mutation hints, and clearly marked inferred notes.
- [ ] Generate `unresolved-calls.md`.
- [ ] Generate `glossary.md` from configured terms only.
- [ ] Create configured concept seed pages only; do not automatically infer domain concepts in v0.1.
- [ ] Omit `concepts/` and concept links when no concepts are configured.

Acceptance:

- [ ] A user can start from `index.md` and navigate the whole pack through links.
- [ ] Every expanded function appears in `call-tree.md`.
- [ ] Unresolved calls are grouped by reason.
- [ ] `data-flow.md` distinguishes parser-verified facts from inferred notes.

### Task 7: Generate NotebookLM Source Bundle

- [ ] Render consolidated Markdown under `notebooklm-source-bundle/`.
- [ ] Include enough context that the bundle remains useful without Obsidian.
- [ ] Preserve source locations and relationship lists.
- [ ] Avoid extremely small fragmented files in the NotebookLM bundle.
- [ ] Implement the default `by-depth-then-source-file` merge strategy.
- [ ] Enforce configured bundle limits: default `maxFiles <= 20`, `maxFileBytes <= 512000`, and `maxTotalBytes <= 5242880`.
- [ ] Render from the same `KnowledgePack` model used by Obsidian output; do not re-run source analysis for NotebookLM.

Acceptance:

- [ ] Bundle contains overview, call tree, function notes, and unresolved calls.
- [ ] Bundle content does not depend on `[[wiki links]]` for core meaning.
- [ ] Bundle validation reports file count and total byte size.
- [ ] Bundle file count, per-file size, and total size stay within configured limits or validation fails.
- [ ] Bundle Markdown parses with a standard Markdown parser and contains no syntax that requires cross-file Obsidian semantics.

### Task 8: Add Validation

- [ ] Validate required frontmatter fields.
- [ ] Validate internal `[[...]]` links.
- [ ] Validate source file existence and line ranges.
- [ ] Validate deterministic output order.
- [ ] Validate generated paths use repository-relative POSIX form.
- [ ] Validate `manifest.json` file hashes and normalized deterministic output.
- [ ] Add small fixture golden files under `test/golden/` and compare them in tests.
- [ ] Emit `validation-report.json`.

Acceptance:

- [ ] Broken links fail validation.
- [ ] Missing source spans fail validation unless explicitly marked unresolved.
- [ ] Depth-limit and policy-filtered calls are warnings, not errors.
- [ ] Snapshot or checksum tests catch nondeterministic file ordering.
- [ ] Golden-file tests catch unintended renderer regressions.
- [ ] Validation report follows the documented `passed`, `manifestPath`, `summary`, `errors[]`, and `warnings[]` schema.

### Task 9: OrcaSlicer Sample Pack

- [ ] Add a small C++ fixture or small entry-function sample under `test/fixtures/cpp/` for fast iteration.
- [ ] Add sample config for `generate_support_areas`.
- [ ] Generate sample output under `docs/Support/knowledge-packs/generate-support-areas`.
- [ ] Include known important symbols: `generate_initial_areas`, `generate_raft_contact`, `sample_overhang_area`, `add_points_along_lines`, and `add_roof_unguarded` when source definitions are available.
- [ ] Compare the generated knowledge pack with the existing HTML graph to confirm the two outputs are complementary.
- [ ] Manually inspect generated phase count and at least three phase examples for over-splitting.

Acceptance:

- [ ] Obsidian can open the generated folder as a vault or subfolder and show links between pages.
- [ ] NotebookLM source bundle can be uploaded/imported as standalone Markdown sources.
- [ ] Existing `docs/Support/generated/generate-support-areas/index.html` remains unchanged unless explicitly regenerated by `code-flow-graph`.

### Task 10: Documentation and Verification

- [ ] Document plugin usage in `tools/code-knowledge-pack/README.md`.
- [ ] Document relationship to `tools/code-flow-graph`.
- [ ] Document known limitations: Tree-sitter precision, C++ templates/macros, unresolved overloads, line-number drift, no incremental generation, and manual NotebookLM import.
- [ ] Document expected generation time for the small fixture and `generate_support_areas` sample; initial targets are small fixture `< 5s` and `generate_support_areas` sample `< 60s` on a typical development machine.
- [ ] Run all plugin tests and source validators.

Acceptance:

- [ ] `npm.cmd test` passes in `tools/code-knowledge-pack`.
- [ ] `npm.cmd run typecheck` passes.
- [ ] `npm.cmd run format:check` passes.
- [ ] Sample pack validation passes.

---

## Validation Strategy

v0.1 should test behavior at three levels:

1. **Unit tests:** config parsing, Markdown rendering, link generation, source-span validation.
2. **Extractor fixture tests:** small C++ fixtures for call discovery and unresolved-call reasons.
3. **Sample generation smoke test:** generate the `generate_support_areas` pack and validate links/source ranges.

The smoke test should not require opening Obsidian or NotebookLM. It should verify local files only.

---

## Known Limitations

- C++ template and overload resolution may remain conservative without Clang LibTooling.
- Macro-heavy code may produce unresolved or approximate call-site facts.
- Generated natural-language explanations should be factual and source-grounded; v0.1 should prefer structured summaries over unsupported inference.
- NotebookLM import remains a manual step unless a later version adds integration.
- Incremental or partial regeneration is out of scope for v0.1; the plugin regenerates the full configured pack.
- `data-flow.md` is a conservative summary, not a full semantic C++ data-flow analysis.
- Performance targets are sample-specific and must be recorded after implementation; v0.1 should keep the small fixture fast enough for routine tests and document expected time for the larger `generate_support_areas` sample.
- The plugin will not provide live browser-side expansion. It generates a complete static knowledge pack from the current checkout and config.

---

## Success Criteria

v0.1 is complete when:

- `tools/code-knowledge-pack` exists as an independent Codex plugin.
- It can generate an Obsidian-compatible Markdown pack for `generate_support_areas`.
- It can generate a NotebookLM-friendly source bundle from the same analysis.
- It reuses shared extraction logic or has a clearly documented temporary dependency on `code-flow-graph/src/extract`.
- It reports unresolved/skipped calls with reason codes.
- It validates links, source spans, and deterministic output.
- The existing HTML graph plugin remains separate and operational.
