# Code Knowledge Pack Handoff Bundle

Date: 2026-06-08

This folder is a self-contained handoff bundle for continuing the general-purpose local code knowledge-base plugin.

## Goal

Continue `code-knowledge-pack` as a reusable plugin/framework:

- Analyze a user-specified project and entry function.
- Extract recursive call relationships and function-internal phases.
- Generate local Markdown knowledge packs.
- Support Obsidian vault usage.
- Support NotebookLM source-bundle usage.

This bundle is intentionally not an OrcaSlicer source-code bundle.

## Included

```text
tools/code-knowledge-pack
tools/code-flow-graph/src/extract
docs/superpowers/plans/2026-06-05-code-knowledge-pack-v0.1.md
docs/superpowers/plans/2026-06-08-code-knowledge-pack-handoff.md
```

`tools/code-flow-graph/src/extract` is included only because `tools/code-knowledge-pack` v0.1 still has transitional imports from that extractor layer.

## Not Included

This bundle intentionally does not include:

- OrcaSlicer source files such as `src/libslic3r/...`
- The generated OrcaSlicer `generate-support-areas` knowledge pack
- `node_modules`
- HTML viewer build output

The next project should provide its own test source project and config.

## First Steps In A New Session

1. Read:

```text
docs/superpowers/plans/2026-06-05-code-knowledge-pack-v0.1.md
docs/superpowers/plans/2026-06-08-code-knowledge-pack-handoff.md
tools/code-knowledge-pack/README.md
tools/code-knowledge-pack/package.json
```

2. Install dependencies:

```powershell
cd tools/code-knowledge-pack
npm.cmd install
```

3. Run baseline checks:

```powershell
npm.cmd test
npm.cmd run typecheck
npm.cmd run format:check
```

4. Add a new test project/config supplied by the user.

5. Continue v0.2 work:

- Make config generic.
- Extract or replace the transitional `tools/code-flow-graph/src/extract` dependency.
- Add better language analyzers.
- Keep Obsidian and NotebookLM outputs as the primary product.

