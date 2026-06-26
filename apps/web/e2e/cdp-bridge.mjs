#!/usr/bin/env node --experimental-websocket
// cdp-bridge.mjs — Zero-dependency CDP bridge for Chrome DevTools Protocol.
// Communicates with Chrome via CDP WebSocket to automate browser pages.
// Usage:
//   node cdp-bridge.mjs <action> [args...] --port <n> --page-index <n>
//
// Actions:
//   navigate <url>         Navigate page
//   set-auth <jwt>         Write JWT to localStorage as 'caroline_token'
//   execute <name> <json>  Call a WebMCP tool via document.modelContext
//   get-tools              List registered WebMCP tools on page
//   get-url                Return current URL
//   wait-ready [--timeout ms]  Poll until WebMCP polyfill active
//   generate-jwt <sub> <email>  Generate HS256 JWT
//   ensure-users           Seed test User A + User B in Postgres
//   eval <js>              Evaluate arbitrary JS in page

import { createHash, createHmac } from 'crypto';

// ─── Args parsing ──────────────────────────────────────────────
function parseArgs() {
  const args = process.argv.slice(2);
  const opts = { port: '9222', pageIndex: 0, timeout: 60000, action: '', cmdArgs: [] };

  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--port' || args[i] === '-p') {
      opts.port = args[++i];
    } else if (args[i] === '--page-index' || args[i] === '-i') {
      opts.pageIndex = parseInt(args[++i], 10);
    } else if (args[i] === '--timeout') {
      opts.timeout = parseInt(args[++i], 10);
    } else if (!opts.action) {
      opts.action = args[i];
    } else {
      opts.cmdArgs.push(args[i]);
    }
  }
  return opts;
}

// ─── CDP WebSocket helpers ────────────────────────────────────
async function cdpFetch(port, path, retries = 3) {
  const url = `http://localhost:${port}${path}`;
  let lastErr;
  for (let attempt = 0; attempt < retries; attempt++) {
    if (attempt > 0) await new Promise(r => setTimeout(r, 1000));
    try {
      const resp = await fetch(url);
      if (!resp.ok) {
        lastErr = new Error(`CDP fetch failed: ${resp.status} ${resp.statusText}`);
        continue;
      }
      return resp.json();
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr || new Error('CDP fetch failed after retries');
}

async function sendCommand(ws, id, method, params = {}, cmdTimeout = 15000) {
  const msg = JSON.stringify({ id, method, params });
  ws.send(msg);
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error(`CDP timeout: ${method}`)), cmdTimeout);
    const handler = (event) => {
      try {
        const resp = JSON.parse(typeof event.data === 'string' ? event.data : event.data.toString());
        if (resp.id === id) {
          clearTimeout(timeout);
          ws.removeEventListener('message', handler);
          if (resp.error) reject(new Error(`CDP error: ${resp.error.message || JSON.stringify(resp.error)}`));
          else resolve(resp.result);
        }
      } catch { /* partial message */ }
    };
    ws.addEventListener('message', handler);
  });
}

async function withPage({ port, pageIndex, timeout }, fn) {
  const pages = await cdpFetch(port, '/json');
  const targets = pages.filter(p => p.type === 'page');
  if (pageIndex >= targets.length) {
    throw new Error(`Page index ${pageIndex} out of range (${targets.length} pages available)`);
  }
  const target = targets[pageIndex];
  const wsUrl = target.webSocketDebuggerUrl;
  if (!wsUrl) throw new Error('No WebSocket URL for page');

  const ws = new WebSocket(wsUrl);
  await new Promise((resolve, reject) => {
    const onOpen = () => { ws.removeEventListener('open', onOpen); ws.removeEventListener('error', onErr); resolve(); };
    const onErr = (e) => { ws.removeEventListener('open', onOpen); ws.removeEventListener('error', onErr); reject(new Error(e?.message || 'WebSocket error')); };
    ws.addEventListener('open', onOpen);
    ws.addEventListener('error', onErr);
    setTimeout(() => reject(new Error('WebSocket connect timeout')), 5000);
  });

  try {
    let id = 1;
    const cdpObj = {
      _timeout: timeout || 15000,
      send: (method, params) => sendCommand(ws, id++, method, params, timeout || 15000),
      target,
    };
    const result = await fn(cdpObj);
    ws.close();
    return result;
  } catch (e) {
    ws.close();
    throw e;
  }
}

async function evalInPage(cdp, expression) {
  const result = await cdp.send('Runtime.evaluate', {
    expression,
    returnByValue: true,
    awaitPromise: true,
    timeout: cdp._timeout || 30000,
  });
  if (result.exceptionDetails) {
    const err = result.exceptionDetails.exception?.description || result.exceptionDetails.text || 'JS error';
    throw new Error(`JS evaluation failed: ${err}`);
  }
  return result.result?.value;
}

// ─── Actions ───────────────────────────────────────────────────
async function actionNavigate(port, pageIndex, url) {
  await withPage({ port, pageIndex }, async (cdp) => {
    await cdp.send('Page.navigate', { url });
    // Wait for page load
    await new Promise((resolve) => {
      const poll = async () => {
        try {
          await cdp.send('Runtime.evaluate', { expression: 'document.readyState', returnByValue: true });
          resolve();
        } catch { setTimeout(poll, 500); }
      };
      setTimeout(poll, 1000);
    });
  });
  return { success: true, url };
}

async function actionSetAuth(port, pageIndex, jwt) {
  await withPage({ port, pageIndex }, async (cdp) => {
    await evalInPage(cdp, `localStorage.setItem('caroline_token', ${JSON.stringify(jwt)})`);
  });
  return { success: true };
}

async function actionGetUrl(port, pageIndex) {
  return withPage({ port, pageIndex }, async (cdp) => {
    const url = await evalInPage(cdp, 'window.location.href');
    return { url };
  });
}

async function actionGetTools(port, pageIndex) {
  return withPage({ port, pageIndex }, async (cdp) => {
    const toolsRaw = await evalInPage(cdp,
      `(async () => {
        const ctx = window.modelContext || document.modelContext;
        if (!ctx) return { error: 'modelContext not available' };
        const raw = ctx.tools;
        if (raw instanceof Map) {
          return Array.from(raw.values()).map(t => ({
            name: t.name,
            description: t.description,
            inputSchema: t.inputSchema,
          }));
        }
        if (Array.isArray(raw)) return raw.map(t => ({
          name: t.name, description: t.description, inputSchema: t.inputSchema,
        }));
        if (ctx.getToolInfos) return ctx.getToolInfos().map(t => ({
          name: t.name, description: t.description, inputSchema: t.inputSchema,
        }));
        return { rawType: typeof raw, keys: Object.keys(raw || {}).slice(0, 20) };
      })()`
    );
    return { tools: toolsRaw || [] };
  });
}

async function actionExecute(port, pageIndex, toolName, jsonParams, timeout, baseUrl = 'http://localhost:5050') {
  return withPage({ port, pageIndex, timeout }, async (cdp) => {
    const params = jsonParams ? JSON.parse(jsonParams) : {};

    // For capture_audio: pre-fetch the WAV in Node.js and inject it as a
    // base64 data URL param. The browser tool converts this to a Blob URL
    // (avoiding the fetch hang and the data: URL canplaythrough stall).
    if (toolName === 'capture_audio' && params.url && typeof params.url === 'string') {
      const wavUrl = params.url.startsWith('http')
        ? params.url
        : `${baseUrl}${params.url.startsWith('/') ? '' : '/'}${params.url}`;
      try {
        const resp = await fetch(wavUrl);
        if (resp.ok) {
          const buf = Buffer.from(await resp.arrayBuffer());
          const b64 = buf.toString('base64');
          if (b64.length < 2_000_000) {
            params.data = `data:audio/wav;base64,${b64}`;
            delete params.url;
          }
        }
      } catch {
        // Pre-fetch failed — let the browser tool fall back with timeout.
      }
    }

    const result = await evalInPage(cdp,
      `(async () => {
        const ctx = window.modelContext || document.modelContext;
        if (!ctx) throw new Error('modelContext not available');
        const tools = ctx.tools instanceof Map ? ctx.tools : (ctx.getToolInfos ? new Map(ctx.getToolInfos().map(t => [t.name, t])) : new Map());
        const tool = tools.get(${JSON.stringify(toolName)});
        if (!tool) throw new Error('Tool not found: ${JSON.stringify(toolName)}');
        return await tool.execute(${JSON.stringify(params)});
      })()`
    );

    // Size guard: if a CDP result is unexpectedly large (e.g. distiller dumped
    // raw Automerge history), truncate to a warning instead of propagating it.
    try {
      const serialized = JSON.stringify(result);
      if (serialized.length > 10_000_000) {
        const msg = `CDP result too large: ${(serialized.length / 1_000_000).toFixed(1)}MB. Truncated.`;
        console.error(msg);
        return { warning: msg, original_bytes: serialized.length };
      }
    } catch { /* unstringifiable result — shouldn't happen with returnByValue */ }

    return result;
  });
}

async function actionWaitReady(port, pageIndex, timeout) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    try {
      const result = await withPage({ port, pageIndex }, async (cdp) => {
        const polyfillReady = await evalInPage(cdp,
          '!!((window.modelContext || document.modelContext) && typeof (window.modelContext || document.modelContext).getTools === "function")'
        );
        if (!polyfillReady) return false;

        const tools = await evalInPage(cdp,
          `(async () => {
            const ctx = window.modelContext || document.modelContext;
            try {
              const tools = await ctx.getTools();
              return tools ? tools.length : 0;
            } catch { return 0; }
          })()`
        );
        return tools > 0;
      });
      if (result) return { ready: true };
    } catch { /* page not ready */ }
    await new Promise(r => setTimeout(r, 2000));
  }
  throw new Error('Timeout waiting for WebMCP polyfill and tool registration');
}

function base64url(buf) {
  return buf.toString('base64url');
}

async function actionGenerateJwt(sub, email) {
  const header = base64url(Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })));
  const payload = base64url(Buffer.from(JSON.stringify({
    sub,
    email,
    iat: Math.floor(Date.now() / 1000),
    exp: Math.floor(Date.now() / 1000) + 86400,
  })));
  const secret = process.env.JWT_SECRET || 'caroline-local-secret';
  const signature = base64url(createHmac('sha256', secret).update(`${header}.${payload}`).digest());
  const jwt = `${header}.${payload}.${signature}`;
  return { jwt, sub, email };
}

async function actionEnsureUsers(backendUrl = 'http://localhost:4050') {
  const users = [
    { id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', email: 'user-a@caroline.dev', displayName: 'User A' },
    { id: 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', email: 'user-b@caroline.dev', displayName: 'User B' },
  ];
  const results = [];
  for (const u of users) {
    const resp = await fetch(`${backendUrl}/api/v1/dev/ensure-user`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(u),
    });
    const data = await resp.json();
    results.push({ ...u, status: resp.status, ...data });
  }
  return { users: results };
}

async function actionEval(port, pageIndex, js, timeout) {
  return withPage({ port, pageIndex, timeout }, async (cdp) => {
    return await evalInPage(cdp, js);
  });
}

// ─── Main ──────────────────────────────────────────────────────
async function main() {
  const { action, cmdArgs, port, pageIndex, timeout } = parseArgs();

  try {
    let result;
    switch (action) {
      case 'navigate': {
        const url = cmdArgs[0];
        if (!url) throw new Error('URL required');
        result = await actionNavigate(port, pageIndex, url);
        break;
      }
      case 'set-auth': {
        const jwt = cmdArgs[0];
        if (!jwt) throw new Error('JWT required');
        result = await actionSetAuth(port, pageIndex, jwt);
        break;
      }
      case 'get-url':
        result = await actionGetUrl(port, pageIndex);
        break;
      case 'get-tools':
        result = await actionGetTools(port, pageIndex);
        break;
      case 'execute': {
        const toolName = cmdArgs[0];
        if (!toolName) throw new Error('Tool name required');
        result = await actionExecute(port, pageIndex, toolName, cmdArgs[1], timeout);
        break;
      }
      case 'wait-ready':
        result = await actionWaitReady(port, pageIndex, timeout);
        break;
      case 'generate-jwt': {
        const sub = cmdArgs[0];
        const email = cmdArgs[1];
        if (!sub || !email) throw new Error('sub and email required');
        result = await actionGenerateJwt(sub, email);
        break;
      }
      case 'ensure-users':
        result = await actionEnsureUsers(cmdArgs[0]);
        break;
      case 'eval': {
        const js = cmdArgs[0];
        if (!js) throw new Error('JS expression required');
        result = await actionEval(port, pageIndex, js, timeout);
        break;
      }
      default:
        console.error('Available actions: navigate, set-auth, execute, get-tools, get-url, wait-ready, generate-jwt, ensure-users, eval');
        process.exit(1);
    }
    console.log(JSON.stringify(result));
  } catch (err) {
    console.error(JSON.stringify({ error: err.message }));
    process.exit(1);
  }
}

main();
