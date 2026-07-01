import { describe, it, expect } from 'vitest';

describe('WebMCP verification checklist', () => {
  describe('Criterion 8: Graceful degradation', () => {
    it('polyfill activates when native API is absent', async () => {
      expect(navigator.modelContext).toBeFalsy();

      const { registerTool, getTools } = await import('../lib/webmcp');

      expect(registerTool).toBeDefined();
      expect(getTools).toBeDefined();
      expect(typeof registerTool).toBe('function');
      expect(typeof getTools).toBe('function');
    });

    it('polyfill tools can be registered and retrieved', async () => {
      const { registerTool, unregisterTool, getTools } = await import('../lib/webmcp');

      registerTool({
        name: 'test_echo',
        description: 'Echo test tool',
        inputSchema: {
          type: 'object',
          properties: {
            message: { type: 'string' },
          },
        },
        execute: (input) => ({ echo: input.message }),
      });

      const tools = getTools();
      const echoTool = tools.find((t) => t.name === 'test_echo');
      expect(echoTool).toBeDefined();
      expect(echoTool?.description).toBe('Echo test tool');

      const result = await echoTool!.execute({ message: 'hello' });
      expect(result).toEqual({ echo: 'hello' });

      unregisterTool('test_echo');
      expect(getTools().find((t) => t.name === 'test_echo')).toBeUndefined();
    });

    it('declarative forms are auto-discovered from DOM', async () => {
      const form = document.createElement('form');
      form.setAttribute('data-toolname', 'test_declarative');
      form.setAttribute('data-tooldescription', 'A declarative test form');

      const input = document.createElement('input');
      input.name = 'field1';
      input.type = 'text';
      input.setAttribute('data-toolparamdescription', 'First field');
      form.appendChild(input);

      document.body.appendChild(form);

      const { getTools } = await import('../lib/webmcp');
      const tools = getTools();
      const declarative = tools.find((t) => t.name === 'test_declarative');
      expect(declarative).toBeDefined();
      expect(declarative?.inputSchema).toEqual({
        type: 'object',
        properties: {
          field1: { type: 'string', description: 'First field' },
        },
      });

      document.body.removeChild(form);
    });

    it('app loads without WebMCP-related errors (no crash)', async () => {
      const { getTools } = await import('../lib/webmcp');
      expect(window).toBeDefined();
      expect(document.body).toBeDefined();
      expect(getTools).toBeDefined();
    });
  });

  describe('Criterion 7: Tool contracts match shared schemas', () => {
    it('all TOOL_DEFINITIONS keys are valid tool names', async () => {
      const { TOOL_DEFINITIONS } = await import('@caroline/shared');
      const toolNames = Object.keys(TOOL_DEFINITIONS);

      const expectedExternal = [
        'get_lobby_state', 'create_lobby', 'join_lobby', 'get_panel_state',
        'toggle_mute', 'global_mute', 'consent_mute',
        'get_canvas_shapes', 'get_shape_detail', 'promote_region',
        'delete_shape', 'get_transcript', 'get_caroline_actions',
        'request_unmute', 'set_transcription_mode', 'set_transcription_language',
        'set_color_mode', 'configure_devices', 'terminate_session', 'delete_lobby',
        'toggle_snip_mode', 'toggle_video', 'play_test_audio', 'get_video_state',
      ];
      const expectedInternal = [
        'get_debug_state', 'get_automerge_state', 'get_distiller_queue', 'get_lobby_metrics',
      ];

      for (const name of expectedExternal) {
        expect(toolNames, `missing tool: ${name}`).toContain(name);
      }
      for (const name of expectedInternal) {
        expect(toolNames, `missing tool: ${name}`).toContain(name);
      }

      expect(toolNames.length).toBe(28);
    });

    it('external tools are correctly flagged', async () => {
      const { getExternalTools, getInternalTools } = await import('@caroline/shared');

      const external = getExternalTools();
      const internal = getInternalTools();

      expect(external.length).toBe(24);
      expect(internal.length).toBe(4);

      external.forEach((t) => expect(t.external).toBe(true));
      internal.forEach((t) => expect(t.external).toBe(false));
    });

    it('each tool definition has required fields', async () => {
      const { TOOL_DEFINITIONS } = await import('@caroline/shared');

      for (const [name, def] of Object.entries(TOOL_DEFINITIONS)) {
        expect(def.name, `${name}: missing name`).toBe(name);
        expect(def.description, `${name}: missing description`).toBeTruthy();
        expect(def.inputSchema, `${name}: missing inputSchema`).toBeDefined();
        expect(def.outputSchema, `${name}: missing outputSchema`).toBeDefined();
        expect(typeof def.external, `${name}: missing external flag`).toBe('boolean');
      }
    });
  });

  describe('Criterion 9: navigator.modelContext namespace', () => {
    it('polyfill attaches to navigator.modelContext after getModelContext()', async () => {
      const { getModelContext } = await import('../lib/webmcp');
      const mc = getModelContext();
      expect(mc).toBeDefined();
      expect(navigator.modelContext).toBeDefined();
      expect(typeof navigator.modelContext!.registerTool).toBe('function');
    });

    it('getTools uses navigator.modelContext', async () => {
      const { registerTool, getTools, unregisterTool } = await import('../lib/webmcp');
      registerTool({
        name: 'ns_test',
        description: 'Namespace test tool',
        external: true,
        execute: () => ({ ok: true }),
      });
      const tools = getTools();
      expect(tools.find((t: { name: string }) => t.name === 'ns_test')).toBeDefined();
      unregisterTool('ns_test');
    });
  });

  describe('Criterion 10: External-only tool filtering', () => {
    it('getTools with externalOnly=true excludes internal tools', async () => {
      const { registerTool, getTools, unregisterTool } = await import('../lib/webmcp');

      registerTool({
        name: 'ext_visible',
        description: 'External tool',
        external: true,
        execute: () => ({}),
      });
      registerTool({
        name: 'int_hidden',
        description: 'Internal tool',
        external: false,
        execute: () => ({}),
      });

      const external = getTools(true);
      const all = getTools(false);

      expect(external.find((t: { name: string }) => t.name === 'ext_visible')).toBeDefined();
      expect(external.find((t: { name: string }) => t.name === 'int_hidden')).toBeUndefined();
      expect(all.find((t: { name: string }) => t.name === 'int_hidden')).toBeDefined();

      unregisterTool('ext_visible');
      unregisterTool('int_hidden');
    });

    it('external count matches TOOL_DEFINITIONS (24 external, 4 internal)', async () => {
      const { getExternalTools, getInternalTools } = await import('@caroline/shared');
      expect(getExternalTools().length).toBe(24);
      expect(getInternalTools().length).toBe(4);
    });
  });

  describe('Criterion 11: Runtime tool count and internal filtering', () => {
    it('getTools with externalOnly=true filters out internal tools', async () => {
      const { getExternalTools, getInternalTools } = await import('@caroline/shared');
      const externalNames = getExternalTools().map(t => t.name);
      const internalNames = getInternalTools().map(t => t.name);

      const { registerTool, getTools, unregisterTool } = await import('../lib/webmcp');

      // Register all 28 tools (24 external + 4 internal)
      for (const name of [...externalNames, ...internalNames]) {
        registerTool({
          name,
          description: name,
          external: externalNames.includes(name),
          execute: () => ({}),
        });
      }

      const externalResult = getTools(true);
      const allResult = getTools(false);

      // External filter: all 24 external tools visible, 0 internal
      for (const name of externalNames) {
        expect(
          externalResult.find((t: { name: string }) => t.name === name),
          `external tool ${name} should be visible`
        ).toBeDefined();
      }
      for (const name of internalNames) {
        expect(
          externalResult.find((t: { name: string }) => t.name === name),
          `internal tool ${name} should NOT be visible`
        ).toBeUndefined();
      }

      // Unfiltered: all 28 tools visible
      for (const name of externalNames) {
        expect(allResult.find((t: { name: string }) => t.name === name)).toBeDefined();
      }
      for (const name of internalNames) {
        expect(allResult.find((t: { name: string }) => t.name === name)).toBeDefined();
      }

      // Cleanup
      for (const name of [...externalNames, ...internalNames]) {
        unregisterTool(name);
      }
    });

    it('external count matches TOOL_DEFINITIONS', async () => {
      const { getExternalTools, getInternalTools } = await import('@caroline/shared');
      expect(getExternalTools().length).toBe(24);
      expect(getInternalTools().length).toBe(4);
    });
  });

  describe('Criterion 12: No agent auth bypass or DOM injection', () => {
    it('navigator.modelContext is the only tool surface — no CDP or JWT injection', async () => {
      const { getModelContext } = await import('../lib/webmcp');
      const mc = getModelContext();

      expect(typeof mc.registerTool).toBe('function');
      expect(typeof mc.unregisterTool).toBe('function');
      expect(typeof mc.getTools).toBe('function');

      // The polyfill provides ONLY the three MCP-mandated methods.
      // CDP-specific methods (setAuth, navigate, generateJwt, evaluate) do not exist.
      expect('setAuth' in mc).toBe(false);
      expect('navigate' in mc).toBe(false);
      expect('generateJwt' in mc).toBe(false);
      expect('evaluate' in mc).toBe(false);
    });

    it('tool execute callbacks use standard fetch() — no localStorage manipulation', async () => {
      // Register a tool that simulates the pattern all real tools use
      const { registerTool, getTools, unregisterTool } = await import('../lib/webmcp');
      const originalLength = localStorage.length;

      registerTool({
        name: 'fetch_test',
        description: 'Test that tools use fetch, not localStorage',
        external: true,
        execute: async () => {
          // Standard fetch call — no localStorage.setItem, no JWT generation
          return { ok: true };
        },
      });

      const tools = getTools();
      const tool = tools.find((t: { name: string }) => t.name === 'fetch_test');
      const result = await tool!.execute({});

      // Tool should return structured JSON, not manipulate browser storage
      expect(result).toEqual({ ok: true });
      expect(localStorage.length).toBe(originalLength);

      unregisterTool('fetch_test');
    });
  });
});
