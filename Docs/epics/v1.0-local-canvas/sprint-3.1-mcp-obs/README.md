# Sprint 3.1: MCP Observability Integration (Official Grafana MCP)

## Objective
Establish Gemini (and other agents) as first-class users of the Caroline observability stack by using the official `mcp-grafana` server. This ensures shared primitives and dashboards between humans and agents.

## Detailed Work Items

### 1. Grafana MCP Integration
Configure and verify the official Grafana MCP server.
- [x] **Capability Check:** Verified `uv` and `uvx` are available on the host.
- [x] **Auth Provisioning:** Created a Grafana Service Account (`gemini-mcp`) and generated a token.
- [x] **Config Verification:** Prepared the configuration for `mcp-grafana`.
- [x] **Smoke Test:** Verify Gemini can use `mcp-grafana` to query logs and dashboards.

### 2. Infrastructure Connectivity
Ensure the agent can reach the local Grafana instance.
- [x] **Networking:** Grafana is accessible at `http://localhost:3051`.
- [x] **Environment Setup:** Token and URL are ready for integration.

## Verification & Definition of Done
- Gemini can successfully retrieve structured logs from Loki via `mcp-grafana`.
- Gemini can list and interact with Grafana dashboards.
- System health is queryable via the official Grafana tools.
