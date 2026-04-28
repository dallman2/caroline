# Sprint 4: Cloud AI & Sanitization (The Brain)

## Objective
Develop the backend "Distiller" that converts transcripts into structured whiteboard nodes.

## Tasks
- [ ] **Transcript Merger:** Build the logic for interleaving and deduplicating asynchronous metadata streams.
- [ ] **Distiller LLM Worker:** Implement the background worker with BYOK Priority-Based Round-Robin scheduling.
- [ ] **Novelty Pre-Filter:** Integrate the embedding-based relevance check to prevent redundant LLM calls.
- [ ] **Server-Side Sanity Layer:** Implement strict schema validation for all Distiller-emitted patches.
