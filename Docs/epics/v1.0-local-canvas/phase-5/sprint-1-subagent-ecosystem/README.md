# Epic v1.0 / Sprint 5.1: Subagent Ecosystem

## 1. Objective
Implement, configure, and deploy five highly specialized Gemini CLI subagents (`observability-auditor`, `k8s-infra-sync`, `automerge-specialist`, `testing-substrate-builder`, `docs-researcher`) locally to automate the enforcement of Project Caroline's architectural mandates, reduce developer toil, and facilitate up-to-date documentation retrieval.

## 2. Rationale & Context
Project Caroline relies heavily on strict conventions such as shared logger metadata, port standardization, complex CRDT logic, and mandatory smoke testing. Enforcing these manually creates friction and introduces human error. By leveraging the Gemini CLI's subagent architecture with novel Model Context Protocol (MCP) integrations, we can provide developers with dedicated "specialists". Furthermore, because some historical documentation or package ecosystem tools deprecate rapidly, we require an agent capable of fetching live, up-to-date documentation via the `context7` MCP server.

## 3. Scope
**In-Scope:**
- Validation or replacement of `@modelcontextprotocol/*` NPM packages, as initial tests showed deprecation or errors.
- Implementation of `.gemini/agents/observability-auditor.md` with `mcp-grafana` integration.
- Implementation of `.gemini/agents/k8s-infra-sync.md` (MCP integration pending validation of alternative to `@modelcontextprotocol/server-kubernetes`).
- Implementation of `.gemini/agents/automerge-specialist.md` with a prototype local CRDT inspector.
- Implementation of `.gemini/agents/testing-substrate-builder.md` (MCP integrations pending validation of alternatives to `@modelcontextprotocol/server-puppeteer` and `@modelcontextprotocol/server-postgres`).
- Implementation of `.gemini/agents/docs-researcher.md` with `context7` MCP integration.
- Local manual scenario testing of all five agents.

**Out-of-Scope:**
- Remote deployment of these subagents.
- Modification of existing application code or infrastructure manifests (the agents will only audit and suggest, or we will only perform tests).
- Automated CI pipeline integration for the CLI subagents.

## 4. Tech Stack
- **Framework:** Gemini CLI Subagent Architecture (Markdown + YAML frontmatter).
- **Integrations:** Model Context Protocol (MCP).
- **Servers:** 
  - `mcp-grafana` (existing via uvx).
  - `context7` (npx).
  - Alternatives for `kubernetes`, `puppeteer`, and `postgres` MCP servers to be determined.
  - Custom local script (Python/Node) for Automerge CRDT binary parsing.

## 5. Execution Plan (Tasks)

### Environment Setup
- [x] Ensure `.gemini/agents/` directory exists.

### Subagent 1: `observability-auditor`
- [x] Create `.gemini/agents/observability-auditor.md`.
- [x] Configure `read_file`, `grep_search`, `run_shell_command` tools.
- [x] Integrate existing `mcp-grafana` via YAML frontmatter `mcpServers` block.
- [x] Embed logging standards (`lobby_id`, `user_id`, `correlation_id`) into the system prompt.
- [x] Embed example Loki LogQL queries (e.g., `{app="caroline-backend"} |= "correlation_id"`).

### Subagent 2: `k8s-infra-sync`
- [x] Create `.gemini/agents/k8s-infra-sync.md`.
- [x] Configure `glob`, `read_file`, `grep_search`, `run_shell_command` tools.
- [x] Find and integrate a functional Kubernetes MCP server.
- [x] Detail standard port mappings (e.g., backend=4050) in the prompt.
- [x] Define workflow to compare `docker-compose.yml` against `k8s/` manifests and local KinD state.

### Subagent 3: `automerge-specialist`
- [x] Create `.gemini/agents/automerge-specialist.md`.
- [x] Configure `read_file`, `grep_search`, `run_shell_command` tools.
- [x] Detail Automerge WASM build pipeline (`copy-wasm.js`) in the prompt.
- [x] (Stretch) Write a minimal Python/Node script to deserialize `.automerge` files and configure it as an MCP server.

### Subagent 4: `testing-substrate-builder`
- [x] Create `.gemini/agents/testing-substrate-builder.md`.
- [x] Configure `read_file`, `write_file`, `run_shell_command` tools.
- [x] Find and integrate functional Puppeteer and Postgres MCP servers.
- [x] Define the mandatory Caroline Vitest/Supertest boilerplate in the prompt.

### Subagent 5: `docs-researcher`
- [x] Create `.gemini/agents/docs-researcher.md`.
- [x] Configure `read_file`, `write_file` tools.
- [x] Integrate `context7` MCP server via YAML frontmatter `mcpServers` block.
- [x] Embed prompt to utilize `context7` for fetching the latest external documentation when other agents encounter deprecated packages or require up-to-date APIs.

## 6. Verification & Acceptance Criteria
- **Agent Registration:** Running `/agents` in the Gemini CLI lists all five subagents without syntax errors in the frontmatter.
- **Observability Smoke Test:** Invoking `@observability-auditor` on a non-compliant file successfully identifies missing `correlation_id` metadata.
- **Infra Drift Smoke Test:** Invoking `@k8s-infra-sync` successfully identifies an artificial port mismatch between `docker-compose.yml` and `k8s/backend/deployment.yaml`.
- **Test Generation Smoke Test:** Invoking `@testing-substrate-builder` successfully writes a runnable smoke test for a dummy backend route, which passes when `pnpm run test --run` is executed.
- **Documentation Retrieval Test:** Invoking `@docs-researcher` with a query about a known recent package update successfully returns accurate, live documentation via `context7`.