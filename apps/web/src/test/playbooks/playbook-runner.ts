import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { registerTool, unregisterTool, getTools } from '../../lib/webmcp';
import { TOOL_DEFINITIONS } from '@caroline/shared';
import type { WebMCPToolRegistration, ToolDefinition } from '@caroline/shared';

export function td(name: string): ToolDefinition {
  const d = TOOL_DEFINITIONS[name];
  if (!d) throw new Error(`Tool definition not found: ${name}`);
  return d;
}

export interface PlaybookStep {
  tool: string;
  description?: string;
  params?: Record<string, unknown> | (() => Record<string, unknown>);
  expect?: Record<string, unknown>;
  expectContains?: Record<string, unknown>;
  expectError?: boolean;
}

export interface Playbook {
  name: string;
  description: string;
  tools: WebMCPToolRegistration[];
  steps: PlaybookStep[];
}

function deepContains(actual: unknown, expected: Record<string, unknown>): boolean {
  if (typeof actual !== 'object' || actual === null) return false;
  const obj = actual as Record<string, unknown>;
  for (const [key, value] of Object.entries(expected)) {
    if (!(key in obj)) return false;
    if (Array.isArray(value)) {
      const actualArr = obj[key];
      if (!Array.isArray(actualArr)) return false;
      for (let i = 0; i < value.length; i++) {
        const expItem = value[i];
        if (typeof expItem === 'object' && expItem !== null && !Array.isArray(expItem)) {
          if (!deepContains(actualArr[i], expItem as Record<string, unknown>)) return false;
        } else {
          if (JSON.stringify(actualArr[i]) !== JSON.stringify(expItem)) return false;
        }
      }
    } else if (typeof value === 'object' && value !== null) {
      if (!deepContains(obj[key], value as Record<string, unknown>)) return false;
    } else {
      const actualVal = obj[key];
      if (JSON.stringify(actualVal) !== JSON.stringify(value)) return false;
    }
  }
  return true;
}

export function definePlaybook(playbook: Playbook): void {
  describe(playbook.name, () => {
    const registeredNames: string[] = [];

    beforeAll(() => {
      playbook.tools.forEach((reg) => {
        registerTool(reg);
        registeredNames.push(reg.name);
      });
    });

    afterAll(() => {
      registeredNames.forEach((name) => unregisterTool(name));
    });

    it('all tool schemas that exist in shared definitions are valid', () => {
      const toolNames = new Set(playbook.tools.map((t) => t.name));
      for (const name of toolNames) {
        const def = TOOL_DEFINITIONS[name];
        if (def) {
          expect(def.name, `${name}: name mismatch`).toBe(name);
          expect(def.description, `${name}: missing description`).toBeTruthy();
          expect(def.inputSchema, `${name}: missing inputSchema`).toBeDefined();
        }
      }
    });

    it(playbook.description, async () => {
      for (const step of playbook.steps) {
        const tools = getTools();
        const tool = tools.find((t) => t.name === step.tool);
        expect(tool, `Tool '${step.tool}' not found in registry`).toBeDefined();

        const description = step.description || `execute ${step.tool}`;

        if (step.expectError) {
          const p = typeof step.params === 'function' ? step.params() : (step.params || {});
          await expect(
            tool!.execute(p),
            description,
          ).rejects.toThrow();
        } else {
          const p = typeof step.params === 'function' ? step.params() : (step.params || {});
          const result = await tool!.execute(p);

          if (step.expect) {
            expect(result, description).toEqual(step.expect);
          }

          if (step.expectContains) {
            expect(
              deepContains(result, step.expectContains),
              `${description}: result does not contain expected subset`,
            ).toBe(true);
          }

          expect(result, `${description}: result should not be undefined`).toBeDefined();
        }
      }
    });
  });
}
