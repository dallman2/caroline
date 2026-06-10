# **WebMCP System Architecture & Implementation Guide**

## **1\. Core Directive**

This project utilizes the experimental **WebMCP (Web Model Context Protocol)** to allow an external Agentic Harness to interact with a cloud-native Web Application.

The fundamental principle of WebMCP is that **the browser acts as a secure mediator**. The Agentic Harness must never directly manipulate the browser's DOM or inject raw scripts. Instead, the frontend web application explicitly declares machine-readable JSON schemas (Tools) that the Agentic Harness can call.

## **2\. Strict Negative Constraints (Anti-Patterns)**

Due to legacy training data, AI agents often attempt to build web automation using outdated paradigms. **The following approaches are strictly forbidden:**

* **NO Headless Browsers:** Do not use Playwright, Puppeteer, Selenium, or any headless browser orchestration.  
* **NO DOM Manipulation:** Do not use page.evaluate(), visual scraping, or CSS selector guessing.  
* **NO Custom Extensions:** Do not attempt to build a custom WebSocket bridge or custom Chrome extension to connect the agent to the browser.  
* **NO Agent Authentication:** Do not build custom API key routing or login flows for the agent. The agent executes tools inside the user's active browser tab, natively inheriting the human user's session cookies and JWTs.

## **3\. The Three-Layer Architecture**

The system consists of three entirely separate layers. The Agentic Harness and the Frontend Web Application **never** communicate directly.

### **Layer A: The Frontend Web Application (The Client)**

The frontend (e.g., React, Vue) is responsible for turning its UI state into an API surface.

* **API Used:** document.modelContext.registerTool({ name, description, inputSchema, execute }).  
* **Stateful Lifecycle:** Tools must be registered dynamically. When a component mounts, register its tools. When it unmounts (or state invalidates the action), unregister the tools. Do not flood the context window with tools for hidden UI elements.  
* **Execution:** The execute: async (params) callback receives a JSON payload, performs standard fetch() or axios calls to the Dockerized backend API (using existing user auth), and returns a structured JSON response.  
* **Polyfills:** Because WebMCP is experimental, the frontend must safely polyfill or check if (window.document && window.document.modelContext) before execution to prevent crashes on unsupported browsers.

### **Layer B: The Extension Bridge (The Middleware)**

Because an external terminal/Python agent cannot securely reach into a live Chrome tab, we rely on a standard open-source Bridge (such as MCP-B). **Do not build this; assume it is provided.**

* **The Extension:** A browser extension (MCP-B, installed from Chrome Web Store) sits in Chrome, reading document.modelContext and executing tools.  
* **The Server:** A lightweight local Stdio/SSE server runs on the host machine.  
* **The Role:** The Bridge acts as a blind pipe. It passes JSON schemas out from the browser to the local server, and pipes JSON execution payloads from the local server back into the browser.

### **Layer C: The Agentic Harness (The Hub)**

The backend AI agent (Python, Node, ADK, etc.) treats the web browser as just another standard MCP server.

* **Connection:** The harness connects *only* to the local Bridge server port. It does not know it is talking to a web browser.  
* **Interaction:** It sends a standard tools/list request to get available actions. It decides on a course of action, and sends a tools/call request containing a strictly typed JSON payload.  
* **Patience:** The harness must wait for the Bridge to return the success/error response from the frontend's execute callback before proceeding to the next step.

## **4\. The Standard Execution Flow (The Handshake)**

When implementing a new feature, follow this exact data flow:

1. **App Mounts:** User navigates to /cart. Frontend calls registerTool("checkout\_cart").  
2. **Agent Discovers:** The Harness sends a tools/list request to the Bridge. Bridge pulls the schema from the active tab and hands it to the Harness.  
3. **Agent Decides:** Harness analyzes the user's prompt and decides to execute checkout\_cart.  
4. **Agent Pushes:** Harness sends the JSON payload to the Bridge.  
5. **Bridge Injects:** Bridge securely triggers the frontend's execute callback with the JSON.  
6. **App Executes:** Frontend runs a fetch('POST /api/checkout') to the cloud-native backend.  
7. **Resolution:** Frontend returns { success: true } to the Bridge, which hands it back to the Harness.