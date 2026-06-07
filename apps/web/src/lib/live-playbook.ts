export interface LivePlaybookStep {
  tool: string;
  description?: string;
  params?: Record<string, unknown>;
  expect?: Record<string, unknown>;
  expectContains?: Record<string, unknown>;
  poll?: {
    intervalMs: number;
    timeoutMs: number;
  };
}

export interface LivePlaybookDefinition {
  name: string;
  description: string;
  steps: LivePlaybookStep[];
}
