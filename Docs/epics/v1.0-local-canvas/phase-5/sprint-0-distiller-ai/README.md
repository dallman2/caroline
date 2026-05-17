# Sprint 5: Distiller AI (The Brain)

## Objective
Implement the "Distiller" LLM integration to convert live speaker transcripts into structured whiteboard nodes within the Automerge document.

## Rationale & Context
With the audio pipeline (Sprint 3) and local sensors (Sprint 3) establishing a stream of metadata, we now need the "Brain" to process this data. The Distiller must understand the conversational context and manipulate the shared state (Automerge) to reflect insights, action items, and visual diagrams discussed by participants.

## Scope

### In-Scope
- **LLM Integration**: Selection of an appropriate model (e.g., GPT-4o or Gemini 1.5 Pro) and establishment of baseline prompts.
- **Transcript Processing**: Refining the merger logic to handle multi-speaker interleaving.
- **Whiteboard Tools**: A set of JSON-schema tools allowing the LLM to create/update nodes, edges, and clusters.
- **State Reflection**: A system for presenting the current Automerge document state to the LLM in a token-efficient, cache-friendly format.
- **Smoke Testing**: Verification of the end-to-end distillation loop from transcript to document patch.

### Out-of-Scope
- **Real-time Voice Synthesis**: (Moved to Epic v2.0).
- **Complex Visual Reasoning**: (Requires Multimodal, deferred to Epic v2.0).
- **Persistent User Memory/Long-term RAG**: (Focus is on the current session's "sliding window").

## Tech Stack
- **LLM Gateway**: Baseten (OpenAI-compatible inference).
- **Client**: `openai` SDK (configured for Baseten).
- **Initial Model**: `openai/gpt-oss-120b` (per `example_code.ts`).
- **State Management**: Automerge (JS/WASM).
- **Context Construction**: Custom "State-to-Text" serializer for efficient prompting.
- **Infrastructure**: Redis Streams (Input), Postgres/Drizzle (Output/Persistence).

## Execution Plan (Tasks)

### 1. Foundation & Connectivity (0 -> 1)
- [x] **Baseten Integration**: Set up the `openai` client using Baseten's base URL and API key.
- [x] **Token Loop Test**: Implement a simple agent wrapper to prove we can send transcripts and receive tokens (streaming).
- [x] **Tool Call Proof-of-Concept**: Verify that the Baseten-hosted model can correctly emit tool call tokens for the whiteboard schema.

### 2. Whiteboard Tooling
- [x] **Whiteboard Toolset**: Define JSON schema for `create_node`, `update_node`, `link_nodes`, and `group_elements`.
- [x] **Tool Executor**: Build the bridge between LLM tool calls and Automerge document changes.

### 3. State Awareness
- [x] **Context Construction**: Implement a "snapshot + delta" system to show the LLM the current whiteboard state without exhausting token windows.
- [x] **Doc Serializer**: Create an agent-friendly markdown/JSON representation of the Automerge graph.

### 4. Integration & Validation
- [x] **Smoke Test**: Create a test suite that feeds a sample transcript into the Distiller and validates the resulting Automerge patches.
- [x] **Sanity Layer**: Implement strict schema validation for all LLM-emitted patches before applying them to the lobby state.

## Verification & Acceptance Criteria
- [x] **Connectivity**: A script can successfully stream a "Hello World" completion from Baseten.
- [x] **Tooling**: The LLM successfully emits a `create_node` tool call given a specific prompt.
- [x] **Functional**: The LLM can successfully create a "Summary" node based on a 1-minute transcript chunk.
- [x] **Performance**: End-to-end latency remains under 10 seconds.
- [x] **Efficiency**: The context construction system avoids redundant state transmission for consecutive LLM calls.
