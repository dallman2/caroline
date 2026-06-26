import '@mcp-b/webmcp-polyfill';
import type { WebMCPTool, WebMCPToolRegistration } from '@caroline/shared';

interface ModelContextAPI {
  registerTool(registration: WebMCPToolRegistration): void;
  unregisterTool(name: string): void;
  getTools(externalOnly?: boolean): WebMCPTool[];
}

declare global {
  interface Window {
    modelContext?: ModelContextAPI;
  }
  interface SubmitEvent {
    agentInvoked?: boolean;
  }
}

function createPolyfill(): ModelContextAPI {
  const tools = new Map<string, WebMCPTool>();

  function inferSchemaFromForm(form: HTMLFormElement): Record<string, unknown> | undefined {
    const fields = form.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(
      'input[name], select[name], textarea[name]'
    );
    if (fields.length === 0) return undefined;

    const properties: Record<string, unknown> = {};
    const required: string[] = [];

    fields.forEach((field) => {
      const name = field.getAttribute('name');
      if (!name) return;

      let type = 'string';
      if (field instanceof HTMLInputElement) {
        if (field.type === 'number') type = 'number';
        else if (field.type === 'checkbox') type = 'boolean';
      } else if (field instanceof HTMLSelectElement) {
        if (field.multiple) type = 'array';
      }

      const paramDesc = field.getAttribute('data-toolparamdescription') || name;
      properties[name] = {
        type,
        description: paramDesc,
      };

      if (field.required) required.push(name);
    });

    const schema: Record<string, unknown> = {
      type: 'object',
      properties,
    };
    if (required.length > 0) schema.required = required;
    return schema;
  }

  function registerDeclarativeForms(): void {
    const forms = document.querySelectorAll<HTMLFormElement>('form[data-toolname]');
    forms.forEach((form) => {
      const name = form.getAttribute('data-toolname');
      const description = form.getAttribute('data-tooldescription');
      const autosubmit = form.getAttribute('data-toolautosubmit') !== null;

      if (!name || tools.has(name)) return;

      const inputSchema = inferSchemaFromForm(form);

      const tool: WebMCPTool = {
        name,
        description: description || name,
        inputSchema: inputSchema || {
          type: 'object',
          properties: {},
        },
        execute: async (input: Record<string, unknown>) => {
          for (const [key, value] of Object.entries(input)) {
            const field = form.querySelector<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(
              `[name="${key}"]`
            );
            if (field) {
              if (field instanceof HTMLInputElement && field.type === 'checkbox') {
                field.checked = Boolean(value);
              } else {
                field.value = String(value ?? '');
              }
            }
          }
          if (autosubmit) {
            const event = new SubmitEvent('submit', {
              cancelable: true,
            });
            Object.defineProperty(event, 'agentInvoked', { value: true });
            form.dispatchEvent(event);
          }
        },
      };

      tools.set(name, tool);
      form.style.setProperty('--tool-form-active', '1');
    });
  }

  if (typeof document !== 'undefined') {
    registerDeclarativeForms();
    const observer = new MutationObserver(() => registerDeclarativeForms());
    observer.observe(document.body || document.documentElement, {
      childList: true,
      subtree: true,
    });
  }

  return {
    registerTool(registration: WebMCPToolRegistration) {
      const { name, description, inputSchema, execute, external } = registration;
      const schema = inputSchema || { type: 'object', properties: {} };
      tools.set(name, {
        name,
        description,
        inputSchema: schema,
        external,
        execute,
      });
      if (typeof document !== 'undefined' && document.modelContext) {
        // MCP-B polyfill boundary: document.modelContext type omits runtime methods (registerTool arg shape differs, unregisterTool absent); cast to polyfill API surface
        const ctx = document.modelContext as unknown as {
          registerTool(d: Record<string, unknown>, o?: { signal?: AbortSignal }): void;
          unregisterTool(n: string): void;
        };
        ctx.registerTool({
          name,
          description,
          inputSchema: schema,
          execute: (args: Record<string, unknown>) => execute(args),
        });
      }
    },

    unregisterTool(name: string) {
      tools.delete(name);
      if (typeof document !== 'undefined' && document.modelContext) {
        // MCP-B polyfill boundary: unregisterTool not on strict ModelContext type
        const ctx = document.modelContext as unknown as { unregisterTool(n: string): void };
        ctx.unregisterTool(name);
      }
    },

    getTools(externalOnly?: boolean) {
      registerDeclarativeForms();
      const all = Array.from(tools.values());
      if (externalOnly) {
        return all.filter((t) => t.external !== false);
      }
      return all;
    },
  };
}

let polyfill: ModelContextAPI | null = null;

export function getModelContext(): ModelContextAPI {
  if (typeof document === 'undefined') {
    return createPolyfill();
  }

  if (document.modelContext) {
    // When MCP-B polyfill or native runtime provides document.modelContext,
    // we still use our own modelContext for sync getTools + external filtering.
    // The MCP-B registerTool is called as a side effect in our registerTool().
  }

  if (!polyfill) {
    polyfill = createPolyfill();
  }

  return polyfill;
}

export function registerTool(registration: WebMCPToolRegistration): void {
  getModelContext().registerTool(registration);
}

export function unregisterTool(name: string): void {
  getModelContext().unregisterTool(name);
}

export function getTools(externalOnly?: boolean): WebMCPTool[] {
  return getModelContext().getTools(externalOnly);
}
