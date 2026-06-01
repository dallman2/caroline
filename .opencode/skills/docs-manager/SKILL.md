---
name: docs-manager
description: Use ONLY when the user is working with Docs/ HTML documentation files
 — sprint plans, epic overviews, audits, data-files, data-task-id, or doc scripts
 (query-open-tasks, validate-docs, mark-tasks-complete, generate-index,
 check-doc-drift, populate-data-files, serve, convert-md-to-html). Do NOT
 use for writing regular application code.
---

# Docs Manager

## Available tools and their usage

All scripts are standalone Node.js ESM in `Docs/scripts/`. Run with:

```bash
node Docs/scripts/<name>.mjs [args]
```

| Script | Purpose | Key flags |
|--------|---------|-----------|
| `query-open-tasks.mjs` | Extract all unchecked tasks grouped by epic/phase/sprint | `--epic <name>`, `--phase <num>` |
| `validate-docs.mjs` | Validate HTML structure, `data-*` attributes, link integrity | `--verbose` |
| `generate-index.mjs` | Regenerate all `index.html` navigation pages | `--dry-run` |
| `mark-tasks-complete.mjs` | Flip task checkboxes given a JSON manifest | `--file <path>`, `--uncheck` |
| `check-doc-drift.mjs` | Cross-reference `data-files` against filesystem | `--audit-output <path>` |
| `populate-data-files.mjs` | Extract file paths from task prose into `data-files` | `--dry-run`, `--epic <name>` |
| `convert-md-to-html.mjs` | One-time markdown-to-HTML converter | `<input.md> [output.html] [--doc-type <type>]` |
| `serve.mjs` | Static file server on `localhost:4040` | `--port <num>` |

## Workflow sequences

### Completing a task
1. Create a JSON manifest: `{ "tasks": [ { "doc": "epics/.../sprint.html", "task_id": "X.Y" } ] }`
2. Pipe to the script: `echo '...' | node Docs/scripts/mark-tasks-complete.mjs`
3. The script flips the checkbox and auto-updates `data-status="completed"` when all tasks are done

### Adding a task
1. Edit the sprint HTML directly
2. Add: `<li data-task-id="X.Y"><input type="checkbox"><div><strong>Task X.Y</strong><data data-files="path/to/file.ts"></data><p>Description.</p></div></li>`

### Scaffolding a new sprint
1. Copy `Docs/templates/sprint-plan.html` into `Docs/epics/<epic>/<phase>/<sprint>/`
2. Update `data-*` attributes on the `<article>`, the `<title>`, the breadcrumb, and CSS path
3. Run `node Docs/scripts/generate-index.mjs` to add it to navigation

### After any doc mutation
1. Run `node Docs/scripts/validate-docs.mjs` to confirm validity
2. If hierarchy changed: run `node Docs/scripts/generate-index.mjs`
3. If file references changed: run `node Docs/scripts/check-doc-drift.mjs`

## Doc hierarchy conventions

| Level | File | Doc type |
|-------|------|----------|
| Root | `Docs/index.html` | `root-index` |
| Epic | `epic-overview.html` | `epic-overview` |
| Epic | `index.html` | `epic-index` |
| Phase | `index.html` | `phase-index` |
| Sprint | `sprint.html` | `sprint-plan` |
| Supplementary | `<name>.html` | `reference` or `audit` |

Key attributes: `data-doc-type`, `data-epic`, `data-phase`, `data-sprint`, `data-status`, `data-task-id`, `data-files`. Paths in `data-files` are relative to the repo root. Templates live in `Docs/templates/`.
