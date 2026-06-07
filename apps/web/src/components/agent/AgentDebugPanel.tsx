import React from 'react';
import type { WebMCPTool } from '@caroline/shared';
import { getTools } from '../../lib/webmcp';

interface AgentDebugPanelProps {
  automergeState: Record<string, unknown>;
  distillerQueue: string[];
  lobbyMetrics: { connections: number; lastSync: number };
}

export const AgentDebugPanel: React.FC<AgentDebugPanelProps> = ({
  automergeState,
  distillerQueue,
  lobbyMetrics,
}) => {
  const tools: WebMCPTool[] = typeof window !== 'undefined' ? getTools() : [];

  return (
    <div className="bg-bg-inset border border-border rounded-lg p-4 max-h-[calc(100vh-4rem)] overflow-y-auto font-mono text-xs">
      <header className="border-b border-border pb-2 mb-4">
        <h3 className="m-0 text-accent text-sm tracking-wider">Agent Debug</h3>
      </header>

      <section className="mb-6">
        <h4 className="m-0 mb-2 text-text text-xs uppercase tracking-wider">Registered Tools ({tools.length})</h4>
        <div className="flex flex-col gap-2">
          {tools.map((tool) => (
            <div key={tool.name} className="p-2 bg-bg rounded-sm">
              <span className="block text-accent font-semibold mb-1">{tool.name}</span>
              <span className="block text-text text-[0.7rem] mb-1">{tool.description}</span>
              <code className="block text-text text-[0.65rem] whitespace-pre-wrap">
                {JSON.stringify(tool.inputSchema, null, 1)}
              </code>
            </div>
          ))}
        </div>
      </section>

      <section className="mb-6">
        <h4 className="m-0 mb-2 text-text text-xs uppercase tracking-wider">Automerge Doc</h4>
        <pre className="bg-bg p-2 rounded-sm text-text text-[0.7rem] whitespace-pre-wrap break-all max-h-80 overflow-y-auto">
          {JSON.stringify(automergeState, null, 2)}
        </pre>
      </section>

      <section className="mb-6">
        <h4 className="m-0 mb-2 text-text text-xs uppercase tracking-wider">Distiller Queue ({distillerQueue.length})</h4>
        <pre className="bg-bg p-2 rounded-sm text-text text-[0.7rem] whitespace-pre-wrap break-all max-h-80 overflow-y-auto">
          {distillerQueue.length > 0
            ? distillerQueue.join('\n')
            : '(empty)'}
        </pre>
      </section>

      <section className="mb-6">
        <h4 className="m-0 mb-2 text-text text-xs uppercase tracking-wider">Lobby Metrics</h4>
        <div className="grid grid-cols-2 gap-2">
          <div className="p-2 bg-bg rounded-sm flex flex-col gap-1">
            <span className="text-text text-[0.65rem] uppercase">Active Connections</span>
            <span className="text-accent font-semibold text-xs">{lobbyMetrics.connections}</span>
          </div>
          <div className="p-2 bg-bg rounded-sm flex flex-col gap-1">
            <span className="text-text text-[0.65rem] uppercase">Last Sync</span>
            <span className="text-accent font-semibold text-xs">
              {lobbyMetrics.lastSync
                ? new Date(lobbyMetrics.lastSync).toISOString()
                : 'N/A'}
            </span>
          </div>
        </div>
      </section>
    </div>
  );
};
