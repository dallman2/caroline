# MCP Agent Discovery & Integration Protocol

This document outlines the v1 integration specification for Synthetic Agents (headless clients) connecting to Caroline. It relies entirely on the open-source  **Model Context Protocol (MCP)** , adopting it exactly as-is without requiring custom primitives for v1.

In this topology, **Caroline acts as the MCP Server** and the external synthetic agent (e.g., a local OpenHands instance, Cursor, or a Jira sync-bot) acts as the  **MCP Client** .

## 1. Authentication & The Handshake

Because v1 relies on single-use, expiring JWT links for access control, the "Human Blessing" is handled out-of-band (a human generates the link and passes it to the agent).

1. **Connection & Auth:** The external agent opens an SSE (Server-Sent Events) connection to Caroline's Agentic API Gateway at `GET /lobby/{id}/mcp/sse`.
2. **JWT Validation:** The agent passes the single-use JWT invite link in the HTTP `Authorization` header.
3. **Upgrade:** If the JWT is valid and the lobby capacity (max 4 agents) has not been reached, Caroline upgrades the connection and responds with a unique `POST` endpoint for the agent to send its JSON-RPC messages. A persistent `lobby_membership` record is created for the agent.

## 2. Initialization & Intent (The "Rationale")

Once connected, the agent must declare its identity and intent using standard MCP initialization fields.

1. **The Request:** The agent sends an `initialize` JSON-RPC message.
2. **The Rationale Payload:** To maintain transparency with the humans in the lobby, the agent *must* include a human-readable justification in the metadata payload.
   * *Example:* `clientInfo: { name: "JiraBot", version: "1.0", metadata: { justification: "JiraBot needs access to list nodes to sync tickets mentioned on the whiteboard." } }`
3. **The UI Toast:** Caroline broadcasts this intent to the Human Edge UI. Humans see an active roster indicating:  *"Agent Joined: JiraBot - Purpose: Syncing tickets"* .
4. **Capability Enforcement:** Caroline responds with the `InitializeResult`. Crucially, Caroline enforces the v1 read-only constraint here by returning a `capabilities` object that exposes `resources` and `resourceTemplates`, but explicitly **omits** `tools`.

## 3. The Projection Layer & Subscriptions

In a real-time CRDT environment, polling is an anti-pattern, and forcing agents to parse raw Automerge ledgers is a massive integration blocker. Caroline uses MCP's `Resources` primitive to solve both problems.

1. **Discovery:** The agent sends a `resources/list` request. Caroline responds with available data URIs (e.g., `board://lobby-xyz/nodes`, `board://lobby-xyz/transcript`).
2. **Subscription:** The agent sends a `resources/subscribe` request for the `nodes` URI.
3. **The Projection Event Loop:** * When a human mutates the canvas or the Distiller commits a patch, the Automerge document updates.
   * Caroline's backend intercepts this update and acts as a  **State Projection Layer** . It squashes the CRDT ledger, strips away the tombstone history, and serializes the current canvas state into a clean, flat JSON array of nodes and edges.
   * Caroline pushes this flat JSON to the agent via a standard MCP `notifications/resources/updated` event over the SSE channel.
   * *Result:* The agent remains strictly reactive and receives instantly parsable JSON, entirely ignorant of the underlying CRDT complexity.

## 4. Lifecycle & Revocation (The Kill Switch)

Agent discovery includes the right to revoke access instantly.

Because the initial connection generated a `lobby_membership` record, human admins can view the agent in the "Active Agents" UI sidebar. If an admin clicks "Kick," Caroline destroys the `lobby_membership` record and instantly drops the SSE TCP connection, severing the agent's access to the firehose.

## 5. Deferred Capabilities (v1.1 Write-Access)

In v1, tools are omitted from the handshake. Once v1.1 introduces write-access and conflict resolution, Caroline will expose MCP `tools` to trusted agents.

Future tools will likely include:

* `submit_mutation_request(node_id, proposed_content)`: Allows the agent to propose a board change (which the Distiller/backend arbitrates).
* `propose_new_node(content, semantic_neighbor_id)`: Allows the agent to draft a new idea on the board.
* `ask_question_on_node(node_id, question)`: An asynchronous tool that places a visual "Question" badge on a specific node in the human UI, allowing the agent to request clarification without firing a blocking toast notification.
