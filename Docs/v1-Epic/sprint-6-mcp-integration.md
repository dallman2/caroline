# Sprint 6: Synthetic Watchers (MCP Integration)

## Objective
Enable external agents to observe the whiteboard state using the Model Context Protocol (MCP).

## Tasks
- [ ] **MCP SSE Gateway:** Implement the SSE connection and JWT validation endpoints for headless agents.
- [ ] **State Projection Layer:** Build the "flattening" logic that projects complex Automerge state into simple JSON for agents.
- [ ] **Agentic API Handshake:** Implement the identity/intent declaration and capability enforcement (read-only in v1).
- [ ] **Revocation UI:** Add the "Kill Switch" for humans to kick active agents from the lobby.
