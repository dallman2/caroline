# Documentation Standards: Project Caroline

This file defines the organizational structure and templates for all documentation within the `Docs/` directory.

## 1. Directory Structure

```text
Docs/
├── architecture/             # High-level system specs and active concerns
├── audits/                   # Point-in-time system audits (performance, security, etc.)
├── epics/                    # Epic-level planning and roadmaps
│   ├── v1.0-local-canvas/    # Active Epic
│   ├── v1.1-cloud-collaboration/
│   └── v2.0-multimodal-agents/
└── GEMINI.md                 # This file (Documentation Mandates)
```

## 2. Naming Conventions

### Epics & Sprints
- **Epic Folders:** `v<Major>.<Minor>-<kebab-case-name>` (e.g., `v1.0-local-canvas`).
- **Sprint Folders:** `sprint-<Major>.<Minor>-<kebab-case-name>` (e.g., `sprint-3.5-audio-worker`).
- **Sprint Plans:** Always named `README.md` and placed inside the sprint folder.
- **Deep-dives:** Use `<kebab-case-name>.md` for complex features inside the sprint folder.

## 3. Mandatory Templates

### Sprint Plan (`README.md`)
Every active sprint must have a `README.md` in its folder using this structure:
1. **Objective:** 1-2 sentences defining the primary goal.
2. **Rationale & Context:** Why now? Links to previous audits or retrospectives.
3. **Scope:** Explicit In-Scope and Out-of-Scope bullet points.
4. **Tech Stack:** Note any new dependencies or architectural shifts.
5. **Execution Plan (Tasks):** Checklists grouped by domain/component.
6. **Verification & Acceptance Criteria:** Description of smoke tests and performance targets.

### Epic Backlog (`epic-backlog.md`)
Future milestones must use this template to maintain context for deferred features:
1. **Epic Theme & Vision:** Overarching goal of the milestone.
2. **Deferred Features / Feature Candidates:** List including Description, Why Deferred, Dependencies/Blockers, and Priority.

### Risk Registry (`architecture/risk-registry.md`)
A living document for active open questions and known technical risks.
1. **Active Open Questions:** Load-bearing ambiguities requiring resolution.
2. **Known Risks & Technical Debt:** Monitored concerns and mitigation strategies.

## 4. Maintenance Mandate
- When a feature is deferred during a sprint, it MUST be moved to the appropriate `epic-backlog.md` with a note on why it was deferred.
- When an "Open Question" is resolved, it MUST be removed from the `risk-registry.md` and integrated into the relevant architecture spec or sprint plan.
