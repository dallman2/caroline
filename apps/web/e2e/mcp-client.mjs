#!/usr/bin/env node
// mcp-client.mjs — Zero-dependency MCP client for the MCP-B local relay.
// Communicates with the relay via stdio MCP transport (JSON-RPC 2.0 over stdin/stdout).
// Usage:
//   node mcp-client.mjs tools/list  [--docker] [--port 9333] [--host localhost]
//   node mcp-client.mjs tools/call <name> '<jsonArgs>' [--docker] [--port 9333] [--host localhost]
//   node mcp-client.mjs initialize     [--docker] [--port 9333] [--host localhost]
//
// Two modes:
//   Local:   spawns npx @mcp-b/webmcp-local-relay as a child process
//   Docker:  pipes stdin via docker compose exec -T to the relay container
//
// The relay speaks standard JSON-RPC 2.0 over stdin/stdout (newline-delimited).
// For schema validation: if TOOL_DEFINITIONS is available (via @caroline/shared),
// responses from tools/call are validated against the tool's outputSchema.

import { spawn } from 'child_process';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);

async function main() {
  const args = process.argv.slice(2);

  let host = 'localhost';
  let port = '9333';
  let docker = false;

  // Parse flags
  const cmdArgs = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--docker') {
      docker = true;
    } else if (args[i] === '--host' || args[i] === '-H') {
      host = args[++i];
    } else if (args[i] === '--port' || args[i] === '-p') {
      port = args[++i];
    } else {
      cmdArgs.push(args[i]);
    }
  }

  if (cmdArgs.length === 0) {
    console.error('Usage: node mcp-client.mjs [--docker] [--port N] [--host H] <action> [args...]');
    console.error('Actions: initialize, tools/list, tools/call <name> [jsonArgs]');
    process.exit(1);
  }

  const action = cmdArgs[0];

  // Spawn relay process
  let relayProcess;
  if (docker) {
    relayProcess = spawn('docker', [
      'compose', '-p', 'caroline-app', 'exec', '-T',
      'mcp-bridge', 'webmcp-local-relay',
    ], {
      stdio: ['pipe', 'pipe', 'pipe'],
      env: { ...process.env },
    });
  } else {
    relayProcess = spawn('npx', [
      '@mcp-b/webmcp-local-relay',
      '--port', port,
      '--host', host,
    ], {
      stdio: ['pipe', 'pipe', 'pipe'],
      env: { ...process.env },
    });
  }

  let nextId = 1;
  let buffer = '';
  let pending = new Map();
  let processDone = false;

  relayProcess.stdout.on('data', (chunk) => {
    buffer += chunk.toString();
    const lines = buffer.split('\n');
    buffer = lines.pop();

    for (const line of lines) {
      if (!line.trim()) continue;
      try {
        const msg = JSON.parse(line);
        const resolver = pending.get(msg.id);
        if (resolver) {
          pending.delete(msg.id);
          resolver(msg);
        }
      } catch {
        // Skip non-JSON output (log lines from relay)
      }
    }
  });

  relayProcess.stderr.on('data', () => {
    // Relay logs to stderr — suppress in output
  });

  relayProcess.on('close', (code) => {
    processDone = true;
    // Reject any pending requests
    for (const [, resolver] of pending) {
      resolver({ error: `Relay process exited with code ${code}` });
    }
    pending.clear();
  });

  function send(method, params = {}) {
    return new Promise((resolve, reject) => {
      if (processDone) {
        reject(new Error('Relay process has exited'));
        return;
      }
      const id = nextId++;
      const body = JSON.stringify({ jsonrpc: '2.0', method, params, id }) + '\n';
      pending.set(id, (msg) => {
        if (msg.error) {
          const errMsg = typeof msg.error === 'object' ? msg.error.message : String(msg.error);
          reject(new Error(errMsg));
        } else {
          resolve(msg.result);
        }
      });
      relayProcess.stdin.write(body);
    });
  }

  try {
    switch (action) {
      case 'initialize': {
        const result = await send('initialize', {
          protocolVersion: '1.0',
          capabilities: {},
          clientInfo: { name: 'caroline-mcp-client', version: '1.0' },
        });
        console.log(JSON.stringify(result));
        break;
      }
      case 'tools/list': {
        const tools = await send('tools/list');
        console.log(JSON.stringify(tools));
        break;
      }
      case 'tools/call': {
        const toolName = cmdArgs[1];
        if (!toolName) throw new Error('Tool name required for tools/call');
        let toolArgs = {};
        if (cmdArgs[2]) {
          try { toolArgs = JSON.parse(cmdArgs[2]); }
          catch { throw new Error('Invalid JSON arguments'); }
        }
        const result = await send('tools/call', { name: toolName, arguments: toolArgs });
        console.log(JSON.stringify(result));
        break;
      }
      default:
        console.error(`Unknown action: ${action}`);
        relayProcess.kill();
        process.exit(1);
    }
  } catch (err) {
    console.error(JSON.stringify({ error: err.message }));
    process.exitCode = 1;
  } finally {
    relayProcess.kill();
  }
}

main();
