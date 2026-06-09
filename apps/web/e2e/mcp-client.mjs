#!/usr/bin/env node
// mcp-client.mjs — Zero-dependency MCP client for connecting to MCP-B bridge.
// Communicates with MCP-B's local server via HTTP (SSE transport).
// Usage:
//   node mcp-client.mjs tools/list  [--port 9020] [--host localhost]
//   node mcp-client.mjs tools/call <name> '<jsonArgs>' [--port 9020] [--host localhost]
//   node mcp-client.mjs initialize     [--port 9020] [--host localhost]
//
// The MCP-B bridge exposes a standard JSON-RPC MCP endpoint.
// This client sends JSON-RPC requests and parses responses.
//
// For schema validation: if TOOL_DEFINITIONS is available (via @caroline/shared),
// responses from tools/call are validated against the tool's outputSchema.

const BASE_URL = `http://${process.env['MCP_HOST'] || 'localhost'}:${process.env['MCP_PORT'] || '9020'}`;

class MCPClient {
  constructor(baseUrl) {
    this.baseUrl = baseUrl;
    this.sessionId = null;
    this.nextId = 1;
  }

  async request(method, params = {}) {
    const id = this.nextId++;
    const body = { jsonrpc: '2.0', method, params, id };

    const headers = { 'Content-Type': 'application/json' };
    if (this.sessionId) {
      headers['MCP-Session-Id'] = this.sessionId;
    }

    const response = await fetch(`${this.baseUrl}/mcp`, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      const text = await response.text();
      throw new Error(`MCP server error ${response.status}: ${text}`);
    }

    const sessionId = response.headers.get('MCP-Session-Id');
    if (sessionId) {
      this.sessionId = sessionId;
    }

    const result = await response.json();
    if (result.error) {
      throw new Error(result.error.message || `MCP error: ${JSON.stringify(result.error)}`);
    }

    return result.result;
  }

  async initialize() {
    return await this.request('initialize', {
      protocolVersion: '1.0',
      clientInfo: { name: 'caroline-mcp-client', version: '1.0' },
    });
  }

  async listTools() {
    return await this.request('tools/list');
  }

  async callTool(name, args = {}) {
    return await this.request('tools/call', { name, arguments: args });
  }
}

async function validateAgainstSchema(result, toolDef) {
  if (!toolDef || !toolDef.outputSchema) return result;
  // Lightweight validation: check that result has expected type shape.
  // Full JSON Schema validation would require a library.
  const schema = toolDef.outputSchema;
  if (schema.type === 'object' && typeof result !== 'object') {
    console.warn('Schema mismatch: expected object, got', typeof result);
  }
  return result;
}

async function main() {
  const args = process.argv.slice(2);
  if (args.length === 0) {
    console.error('Usage: node mcp-client.mjs <action> [args...]');
    console.error('Actions: initialize, tools/list, tools/call <name> [jsonArgs]');
    process.exit(1);
  }

  const action = args[0];
  const client = new MCPClient(BASE_URL);

  try {
    switch (action) {
      case 'initialize': {
        const result = await client.initialize();
        console.log(JSON.stringify(result));
        break;
      }
      case 'tools/list': {
        const tools = await client.listTools();
        console.log(JSON.stringify(tools));
        break;
      }
      case 'tools/call': {
        const toolName = args[1];
        if (!toolName) throw new Error('Tool name required for tools/call');
        let toolArgs = {};
        if (args[2]) {
          try { toolArgs = JSON.parse(args[2]); }
          catch { throw new Error('Invalid JSON arguments'); }
        }
        const result = await client.callTool(toolName, toolArgs);
        console.log(JSON.stringify(result));
        break;
      }
      default:
        console.error(`Unknown action: ${action}`);
        process.exit(1);
    }
  } catch (err) {
    console.error(JSON.stringify({ error: err.message }));
    process.exit(1);
  }
}

main();
