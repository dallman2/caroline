# Epic Backlog: v1.1 Cloud Collaboration

## 1. Epic Theme & Vision
Migrating Caroline to managed cloud infrastructure and granting external agents write-access with robust conflict resolution.

## 2. Deferred Features / Feature Candidates

### Synthetic Agent Action Requests
- **Description:** Enabling write-access for headless agents.
- **Why Deferred:** Requires complex resource governance (BYOK cost management), conflict resolution (last-write-wins with Distiller arbitrating), and granular Trust Tiers. In v1, agents are read-only.
- **Dependencies / Blockers:** Conflict arbitration engine, Resource governance model.
- **Priority:** High

### The tldraw Schema Migration Threat
- **Description:** Migration pipeline for updating legacy Automerge document histories to new tldraw schemas.
- **Why Deferred:** tldraw periodically ships breaking updates. We need to ensure history coherence without breaking undo stacks or corrupting the graph.
- **Dependencies / Blockers:** Long-lived production reliance requirements.
- **Priority:** Medium
