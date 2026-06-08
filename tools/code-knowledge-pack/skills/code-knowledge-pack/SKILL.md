---
name: code-knowledge-pack
description: Generate and validate Obsidian/NotebookLM Markdown knowledge packs for entry-function code understanding
---

# Code Knowledge Pack

Use this skill when a user asks Codex to generate, inspect, or validate a local Markdown knowledge pack for an entry function.

## Commands

Run commands from `tools/code-knowledge-pack`.

- Generate: `npm.cmd run generate -- --config <knowledge-pack.config.json>`
- Spike extraction: `npm.cmd run spike -- --config <knowledge-pack.config.json>`
- Validate existing output: `npm.cmd run validate -- --out <knowledge-pack-dir>`

The CLI is the normal local entry point. This skill is the Codex-facing operating guide.

## Constraints

- Keep generated source paths repository-relative and POSIX-style.
- Do not mutate `tools/code-flow-graph` output when generating a knowledge pack.
- Record unresolved calls with explicit reason codes instead of hiding them.
- NotebookLM output must not depend on Obsidian-only `[[wiki links]]` for core meaning.
