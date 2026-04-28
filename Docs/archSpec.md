# Architecture Specification: Project Caroline (Ambient Scribe)

## 1. System Overview

**Project Caroline** is a multiplayer, ambient LLM scribe. Its primary directive is to act as a "wallflower" during collaborative sessions—listening to spoken brainstorming, reading physical/emotional context, and asynchronously organizing those inputs into a persistent, spatial multimedia whiteboard.

The system treats both humans and external AI agents as first-class citizens. It relies on a strict **Edge-Cloud Symbiosis** to maintain high contextual awareness while minimizing cloud compute costs. The AI is the canvas and the memory, never the conversation.

**v1 Deployment & Acceptance Criteria:**

The v1 implementation is strictly designed for local execution. The target deployment environment is a local Docker/Kubernetes setup (e.g., Minikube, Kind, or Docker Compose). The ultimate acceptance criteria for v1 is: **A production-style K8s cluster running entirely locally, with all components passing end-to-end smoke tests.** Migration to managed cloud infrastructure (v1.1) will only occur once this local cluster is fully stable.

## 2. Component Topology

### 2.1 The Edge (Client Topology)

The edge is split into two types of players: Human Clients (with UI/hardware sensors) and Synthetic Clients (Headless Agents).

#### 2.1.1 The Human Edge (UI / Hardware)

Runs on user hardware. While the system functions as a real-time meeting room, AI extraction remains strictly local. **Audio and video are streamed between participants, but they are downsampled and compressed (640x480 for video) to preserve bandwidth. The AI dictates and processes this data *****locally***** before sending metadata to the backend.**

* **Continuous Dictation Engine (Graceful Degradation Pipeline)** :
* *Diarization Strategy (The Co-location Problem)* : By default, uses  **Transcript-per-mic** , tagging output with the local User ID. However, to handle conference rooms, the client supports an explicit **Shared-Mic Mode** (which disables speaker attribution and tags utterances as `room:unknown`). Furthermore, clients utilize network/audio correlation to detect co-location and automatically elect a primary transcriber to prevent duplicate echo-transcripts.
* *Tier 1 (Preferred - Pure Edge)* : WebAssembly + WebGPU running `Whisper-small` or `Whisper-base`. *(Note: `Whisper-tiny` is explicitly rejected as it exhibits unacceptable word-error rates on technical vocabulary).*
* *Tier 2 (Fallback - Native OS/Browser)* : Web Speech API (`window.SpeechRecognition`). We accept this as the quality floor for unsupported hardware, acknowledging its quirks.
* **Peripheral Vision Tracker** : TensorFlow.js monitors webcam feeds locally to extract physical state (posture, gaze) into text metadata tags.
* **The Spatial Canvas (tldraw)** : The frontend UI where users interact with both freeform sketches and distilled data nodes.
* **Visual Chat Log** : A persistent transcript UI visually differentiating human speech from Caroline's internal tool executions. Every patch executed by Caroline features an inline "Undo" button. To prevent dangling references, **undos are patch-atomic** (undoing a specific tool call rolls back the entire multi-call patch it belongs to).
* **Global Mute (Off-the-Record Mode)** : A room-wide mute button that halts client-side audio processing. To re-enable dictation, **all** active users in the room must consent. *Crucial UX constraint:* Consent requirements automatically expire for any user who has been disconnected for more than 30 seconds to prevent permanently deadlocked rooms.

#### 2.1.2 The Synthetic Edge (Headless Agents)

External autonomous agents (e.g., a user's local coding agent, a Jira sync-bot) that join the lobby as first-class participants.

* **Agentic API Gateway & CRDT Abstraction** : A headless connection protocol (WebSocket/SSE) allowing external agents to authenticate using a valid single-use JWT invite link. **Crucially, this gateway acts as a strict translation layer.** External agents do *not* speak Automerge or handle CRDT conflict logic. Caroline projects the complex Automerge state into a clean, flat JSON schema before broadcasting it to agents.
* **State Observers (Read-Only)** : **In v1, Synthetic Agents are strictly read-only observers.** They can subscribe to the State Firehose to "watch" the persistent state and act in their  *existing external sandboxes* , but they **cannot** submit mutation requests back to the whiteboard. (Write-access and Agent Action Requests are deferred to v1.1).

### 2.2 The Transport Layer

* **Ambient Payload (Ingress)** : Constant, lightweight JSON streams sent from Client to Server containing the locally processed metadata. Strictly routed via `lobby_id`.
* **Meeting Stream (Ingress/Egress)** : Low-bandwidth, compressed WebRTC channels for human-to-human communication. *These streams flow continuously and securely between participants independent of the AI's transcription state.*
* **State Firehose (Egress)** : A bidirectional real-time sync channel broadcasting updates. Human clients receive raw Automerge CRDT sync patches, while Synthetic Agents receive flattened JSON projections via MCP SSE events.

### 2.3 The Backend (Local Cloud for v1)

The backend is an asynchronous processing engine. For v1, this entire stack runs via local containers/K8s.

* **Transcript Merger** : Ingests asynchronous streams and interleaves them line-by-line. Uses baseline OS-level clock sync (~0.1s tolerance). Implements deduplication heuristics to drop overlapping, identical text strings caused by lingering physical co-location echoes.
* **The Ambient Buffer (Ephemeral State)** : Redis / In-Memory Cache maintaining a sliding window of the Master Transcript.
* **The Distiller (Core LLM Worker - BYOK Model)** : A scheduled background worker that reads the buffer and extracts actionable concepts into "Node Patches."
* *BYOK Scheduling Policy* : Because limits are per-key, tick dispatching across multiple lobbies using the same key relies on a **Priority-Based Round-Robin** policy, granting priority to the lobby the user is actively viewing.
* *Novelty Pre-Filter* : To prevent infinite "thinking loop" token burn during off-topic tangents, the Distiller utilizes a cheap, local embedding-based novelty check on the buffer delta. If the delta falls below the semantic relevance threshold, the LLM is not invoked.
* *The Sanity Layer* : The LLM is a single point of hallucination. Before any LLM-emitted patch is committed, it passes through a strict Server-Side Schema Validator. It verifies all node IDs exist, coordinates are within bounds, and parent-child relationships are logically sound.
* **Persistent Whiteboard State (Automerge)** :
* *Tech Stack* :  **Automerge** . Serves as the conflict-free single source of truth.
* *The Bridge Validator* : Automerge enforces JSON validity, but tldraw enforces shape validity. We implement a strict validation layer *after* the Automerge merge but *before* the tldraw render to reject/repair structurally invalid states (e.g., corrupted bounding boxes).
* *Retention & Sync Strategy (Resolved)* : To guarantee sub-3-second join times for new clients, the backend implements a scheduled compaction job that enforces a strict **48-hour rolling window** of causal history. Operations older than 48 hours are squashed into a binary snapshot using Automerge's `.save()`. This bounds the initial sync payload to typically 2–5MB (absolute peak ~20MB for highly active lobbies) while preserving two full days of granular "1-Click Undo" time-travel for users.

### 2.4 The Data Model: The Mixed-Media Canvas

The whiteboard is powered by  **tldraw** , functioning simultaneously as an unconstrained brainstorming space and a structured data-graph.

* **1. Freeform Content (The Sketch Layer):** Users draw freely and drop images within finite, expanding bounds.
* **2. Formalized Content (Inert Data Nodes):** Custom React components embedded directly into the canvas. Nodes act as shallow containers (Nesting Factor = 1) and possess distinct semantic edges.
* **3. The ROI Promotion Workflow (Snipping):**
  * A user drags a Region of Interest (ROI) bounding box over a cluster of freehand sketches and text.
  * Triggering **"Promote"** converts everything inside the box into a flattened bitmap image, wrapped in a Formalized Data Node.
  * *(Note: Passing this bitmap to a multimodal LLM to auto-populate structured metadata is explicitly deferred to v2. In v1, it simply becomes a formalized image node).*

### 2.5 The Lobby Abstraction & Access Control

Lobbies function similarly to Discord voice channels, providing contextual isolation.

**Access Control & Roles:**

* **Capacity Limits:** Lobbies are capped to **8 Humans** and **4 Synthetic Agents** simultaneously to prevent edge-case token sprawl.
* **JWT Invites & Persistent Revocation:** Entry is gated by single-use, expiring JWT links. Upon entry, a persistent `lobby_membership` database record is created. This allows admins to explicitly revoke access for users who are currently offline, immediately removing the lobby from their dashboard.
* **Ownership & Grace Periods:** A lobby creator can cede full ownership to another participant. Because this is a high-risk action, it requires a confirmation modal displaying the new owner's identity and initiates a **24-hour grace period** during which the original owner can revert the transfer.

### 2.6 Authentication & Identity

For v1, there is strict reliance on **Google SSO** and **GitHub SSO** as the only two identity providers.

### 2.7 Cost & API Governance (BYOK)

Caroline relies on user-provided API keys (BYOK), acting as a protective dispatch layer.

* **API-Key Level Aggregation:** Token usage and rate limits are aggregated globally at the  *API Key level* .
* **Common-Sense Debouncing:** The system enforces a robust debouncer aligned with published provider limits (with backend padding to prevent key blacklisting).
* **Predictable Token Burn:** Combines inert nodes, lobby capacity caps, and the Distiller Novelty Pre-Filter to guarantee token usage scales linearly with  *actual work done* , not time elapsed.

## 3. Data Flow Execution (The Loop)

1. **Ingest** : Human speaks (Edge dictation parses text locally) OR User manipulates the Canvas.
2. **Transmit & Merge** : Client sends metadata to Backend. Backend interleaves and deduplicates transcript data.
3. **Buffer & Pre-Filter** : Backend appends to Redis Buffer. The Novelty Pre-Filter evaluates the delta for semantic relevance.
4. **Distill & Sanitize** : If relevant, the Distiller LLM generates a "Node Patch." The Server-Side Sanity Layer validates the patch for structural integrity.
5. **Evaluate & Revert** :

* *Verbal Corrections* : Human verbal corrections append `delete/create` operations to the current tick.
* *Atomic Undo* : If a user clicks "Undo" in the Visual Chat Log, the client issues a strict Automerge rollback of that  *entire Distiller patch* , injecting a system message requesting human clarification before retrying.

1. **Commit & Sync** : The validated Node Patch is merged into Automerge, passes the Bridge Validator, and is broadcasted to all peers.
2. **React** : Human clients render the Canvas. Synthetic Agents (read-only) observe the projected JSON state via MCP SSE.

## 4. Open Ambiguity Points & Risk Registry (v1 Checklist)

The following load-bearing systems and edge cases remain open design questions and must be architected before writing production code for v1.

### 4.1 Synthetic Agent Discovery Protocol

* [ ] **MCP Adoption Strategy:** We intend to use the Model Context Protocol (MCP) for agent discovery and capability declarations. Do we adopt MCP exactly as-is, extend it with custom Caroline-specific primitives, or define a lighter proprietary handshake for v1?

### 4.2 Privacy, Consent & Compliance (v1.1 Launch Blocker)

* [ ] **Data Residency & Deletion:** While v1 is local, a managed cloud v1.1 faces immediate US/EU recording-consent and PII liabilities. We must formally define whether Master Transcripts persist beyond the Distiller flush, and guarantee a structural "Right-to-Deletion" for all user audio metadata.

## 5. Deferred Roadmap & Architectural Constraints

The following features are explicitly deferred to guarantee a focused, stable v1.

### 5.1 Synthetic Agent Action Requests (v1.1)

* Enabling write-access for headless agents requires complex resource governance (who pays the BYOK token cost for an agent's request?), conflict resolution (last-write-wins with Distiller arbitrating), and granular Trust Tiers. In v1, agents are read-only.

### 5.2 The tldraw Schema Migration Threat (v1.1)

* **Historical Op Coherence:** tldraw periodically ships breaking updates to its internal shape schemas. We must establish a migration pipeline capable of updating legacy Automerge document histories to new tldraw schemas over time *without* breaking the undo stack or corrupting the graph logic. This is deferred until v1.1 when long-lived, production reliance becomes a factor.

### 5.3 Internal Agentic Nodes & Cloud Sandbox Security (v2)

* Incorporating "Active Agentic Nodes" locally inside Caroline requires micro-VM isolation (e.g., Firecracker), egress network allowlists, and internal secrets passthrough.

### 5.4 Active Multimodal Vision (v2)

* Routing live meeting video to a multimodal Foveal Engine, and passing user-snipped ROI bitmaps to a multimodal LLM to auto-populate structured metadata, are both deferred.

### 5.5 Heterogeneous Model Tooling (v2)

* Supporting Anthropic-style XML tool schemas and non-OpenAI API formats inside the BYOK Distiller.

### 5.6 Cross-Lobby Connections (v2)

* Implementing "Graph Portals" allowing nodes to share direct semantic edges across isolated CRDT documents.
