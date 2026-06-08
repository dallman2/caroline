#!/usr/bin/env node
// cdp-bridge.mjs — Minimal Chrome DevTools Protocol bridge for WebMCP playbook execution.
// Zero dependencies (Node.js 22+ built-in WebSocket and fetch).
// Usage:
//   node cdp-bridge.mjs get-tools       [--port 9222]
//   node cdp-bridge.mjs execute <name> '<jsonParams>' [--port 9222]
//   node cdp-bridge.mjs navigate <url>  [--port 9222]
//   node cdp-bridge.mjs set-auth '<jwt>' [--port 9222]
//   node cdp-bridge.mjs wait-ready      [--port 9222] [--timeout 15000]
//   node cdp-bridge.mjs get-url         [--port 9222]

class CDPSession {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.ws = null;
    this.callbacks = new Map();
    this.nextId = 1;
    this.error = null;
  }

  async connect() {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(this.wsUrl);
      this.ws = ws;

      const timeout = setTimeout(() => {
        ws.close();
        reject(new Error('WebSocket connection timed out'));
      }, 10000);

      ws.onopen = () => {
        clearTimeout(timeout);
        resolve();
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data.toString());
          const cb = this.callbacks.get(msg.id);
          if (cb) {
            this.callbacks.delete(msg.id);
            if (msg.error) {
              cb.reject(new Error(msg.error.message || 'CDP error'));
            } else {
              cb.resolve(msg.result);
            }
          }
        } catch (e) {
          // ignore parse errors
        }
      };

      ws.onerror = () => {
        clearTimeout(timeout);
        reject(new Error('WebSocket connection error'));
      };

      ws.onclose = () => {
        clearTimeout(timeout);
        // Reject any pending callbacks
        for (const [, cb] of this.callbacks) {
          cb.reject(new Error('WebSocket closed'));
        }
        this.callbacks.clear();
      };
    });
  }

  async send(method, params = {}) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      throw new Error('WebSocket not connected');
    }

    return new Promise((resolve, reject) => {
      const id = this.nextId++;
      this.callbacks.set(id, { resolve, reject });

      const timeout = setTimeout(() => {
        this.callbacks.delete(id);
        reject(new Error(`CDP command timed out: ${method}`));
      }, 30000);

      const origResolve = resolve;
      const origReject = reject;

      // Override to clear timeout
      const wrappedResolve = (result) => {
        clearTimeout(timeout);
        origResolve(result);
      };
      const wrappedReject = (err) => {
        clearTimeout(timeout);
        origReject(err);
      };

      this.callbacks.set(id, { resolve: wrappedResolve, reject: wrappedReject });

      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  close() {
    if (this.ws) {
      this.ws.close();
    }
  }
}

async function main() {
  const args = process.argv.slice(2);
  if (args.length === 0) {
    console.error('Usage: node cdp-bridge.mjs <action> [args...]');
    console.error('Actions: get-tools, execute <name> <params>, navigate <url>, set-auth <token>, wait-ready, get-url');
    process.exit(1);
  }

  const action = args[0];
  const port = parseInt(parseFlag(args, '--port') || '9222', 10);
  const timeout = parseInt(parseFlag(args, '--timeout') || '15000', 10);

  let session;
  try {
    session = await connectToPage(port);
    const result = await executeAction(session, action, args.slice(1), timeout);
    if (result !== undefined) {
      console.log(JSON.stringify(result));
    }
  } catch (err) {
    console.error(JSON.stringify({ error: err.message }));
    process.exit(1);
  } finally {
    if (session) session.close();
  }
}

async function connectToPage(port) {
  const res = await fetch(`http://localhost:${port}/json`);
  const pages = await res.json();
  if (!pages.length) {
    throw new Error('No open pages found. Ensure Chrome is running with --remote-debugging-port=' + port);
  }
  const page = pages.find(p => p.type === 'page');
  if (!page) throw new Error('No navigable page found. Open a tab in Chrome.');
  if (!page.webSocketDebuggerUrl) throw new Error('No WebSocket debugger URL on page');
  
  const session = new CDPSession(page.webSocketDebuggerUrl);
  await session.connect();
  
  // Enable required domains
  await session.send('Page.enable');
  await session.send('Runtime.enable');
  
  return session;
}

async function executeAction(session, action, actionArgs, timeout) {
  switch (action) {
    case 'get-tools':
      return await getTools(session);
    case 'execute':
      return await executeTool(session, actionArgs[0], actionArgs[1]);
    case 'navigate':
      return await navigate(session, actionArgs[0]);
    case 'set-auth':
      return await setAuthToken(session, actionArgs[0]);
    case 'wait-ready':
      return await waitForPolyfill(session, timeout);
    case 'get-url':
      return await getCurrentUrl(session);
    default:
      throw new Error(`Unknown action: ${action}`);
  }
}

function parseFlag(args, flag) {
  const idx = args.indexOf(flag);
  if (idx !== -1 && idx + 1 < args.length) {
    return args[idx + 1];
  }
  return null;
}

async function evaluate(session, expression, awaitPromise = false) {
  const result = await session.send('Runtime.evaluate', {
    expression,
    returnByValue: true,
    awaitPromise,
  });

  if (result.exceptionDetails) {
    const exc = result.exceptionDetails;
    const text = exc.exception?.description || exc.text || 'Unknown exception';
    throw new Error(text);
  }

  return result.result?.value;
}

async function getTools(session) {
  return await evaluate(session, `
    (() => {
      if (typeof document === 'undefined' || !document.modelContext) return [];
      const mc = document.modelContext;
      const tools = mc.getTools();
      return tools.map(t => ({
        name: t.name,
        description: t.description,
        inputSchema: t.inputSchema,
      }));
    })()
  `);
}

async function executeTool(session, toolName, paramsJson) {
  if (!toolName) throw new Error('Tool name required');
  let params = {};
  if (paramsJson) {
    try { params = JSON.parse(paramsJson); } catch { throw new Error('Invalid JSON params'); }
  }

  const paramStr = JSON.stringify(params);
  const toolNameStr = JSON.stringify(toolName);

  return await evaluate(session, `
    (async () => {
      if (typeof document === 'undefined' || !document.modelContext) {
        throw new Error('modelContext not available');
      }
      const mc = document.modelContext;
      const tools = mc.getTools();
      const tool = tools.find(t => t.name === ${toolNameStr});
      if (!tool) throw new Error('Tool not found: ${toolNameStr}');
      return tool.execute(${paramStr});
    })()
  `, true);
}

async function navigate(session, url) {
  if (!url) throw new Error('URL required');
  // Use Page.navigate instead of Runtime.evaluate for reliable navigation
  const result = await session.send('Page.navigate', { url });
  if (result.errorText) {
    throw new Error(result.errorText);
  }
  // Wait briefly for page load
  await new Promise(r => setTimeout(r, 1000));
  return { navigated: url, frameId: result.frameId };
}

async function setAuthToken(session, token) {
  if (!token) throw new Error('Token required');
  await evaluate(session, `
    (() => {
      localStorage.setItem('caroline_token', ${JSON.stringify(token)});
      return 'token_set';
    })()
  `);
  return { token_set: true };
}

async function waitForPolyfill(session, timeoutMs) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const hasPolyfill = await evaluate(session, `
        (() => {
          return typeof document !== 'undefined'
            && typeof document.modelContext !== 'undefined'
            && typeof document.modelContext?.getTools === 'function';
        })()
      `);
      if (hasPolyfill) return { polyfill_ready: true };
    } catch (e) {
      // Page may be navigating — retry
    }
    await new Promise(r => setTimeout(r, 500));
  }
  throw new Error(`Polyfill not ready after ${timeoutMs}ms`);
}

async function getCurrentUrl(session) {
  const url = await evaluate(session, `(() => window.location.href)()`);
  return { url };
}

main();
