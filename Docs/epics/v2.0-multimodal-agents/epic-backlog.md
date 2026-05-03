# Epic Backlog: v2.0 Multimodal Agents

## 1. Epic Theme & Vision
Introducing active multimodal vision, secure execution sandboxes for agents, and advanced co-location intelligence.

## 2. Deferred Features / Feature Candidates

### Internal Agentic Nodes & Cloud Sandbox Security
- **Description:** Incorporating "Active Agentic Nodes" locally inside Caroline.
- **Why Deferred:** Requires micro-VM isolation (e.g., Firecracker), egress network allowlists, and internal secrets passthrough.
- **Dependencies / Blockers:** Secure sandbox infrastructure.
- **Priority:** Medium

### Active Multimodal Vision
- **Description:** Peripheral Vision Tracker (posture, gaze via TF.js) and ROI bitmap processing.
- **Why Deferred:** High complexity and bandwidth/compute considerations.
- **Dependencies / Blockers:** Local vision processing optimization.
- **Priority:** High

### Co-location & Diarization Heuristics
- **Description:** Automated co-location detection and primary transcriber election.
- **Why Deferred:** Complex network/audio correlation requirements.
- **Dependencies / Blockers:** Reliability in shared acoustic environments.
- **Priority:** Medium

### Heterogeneous Model Tooling
- **Description:** Supporting Anthropic-style XML tool schemas and non-OpenAI API formats.
- **Why Deferred:** v1 focuses on OpenAI-compatible formats for simplicity.
- **Dependencies / Blockers:** Multi-provider tool abstraction.
- **Priority:** Low

### Cross-Lobby Connections
- **Description:** "Graph Portals" allowing nodes to share direct semantic edges across isolated CRDT documents.
- **Why Deferred:** Complex cross-document state management.
- **Dependencies / Blockers:** CRDT federation or portal primitives.
- **Priority:** Low

### Granular Attribute-Based Access Control
- **Description:** Replacing hand-rolled RBAC with a library like CASL.
- **Why Deferred:** Stateless RBAC is sufficient for v1.
- **Dependencies / Blockers:** Need for complex, attribute-based permissions.
- **Priority:** Medium
