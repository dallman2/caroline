import React from 'react';
import type { WebMCPTool } from '@caroline/shared';
import { getTools } from '../../lib/webmcp';
import styles from './AgentDebugPanel.module.css';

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
    <div className={styles.panel}>
      <header className={styles.header}>
        <h3>AGENT DEBUG INTERFACE</h3>
      </header>

      <section className={styles.section}>
        <h4>Registered Tools ({tools.length})</h4>
        <div className={styles.toolList}>
          {tools.map((tool) => (
            <div key={tool.name} className={styles.toolItem}>
              <span className={styles.toolName}>{tool.name}</span>
              <span className={styles.toolDesc}>{tool.description}</span>
              <code className={styles.toolSchema}>
                {JSON.stringify(tool.inputSchema, null, 1)}
              </code>
            </div>
          ))}
        </div>
      </section>

      <section className={styles.section}>
        <h4>Automerge Doc</h4>
        <pre className={styles.dump}>
          {JSON.stringify(automergeState, null, 2)}
        </pre>
      </section>

      <section className={styles.section}>
        <h4>Distiller Queue ({distillerQueue.length})</h4>
        <pre className={styles.dump}>
          {distillerQueue.length > 0
            ? distillerQueue.join('\n')
            : '(empty)'}
        </pre>
      </section>

      <section className={styles.section}>
        <h4>Lobby Metrics</h4>
        <div className={styles.metricsGrid}>
          <div className={styles.metric}>
            <span className={styles.metricLabel}>Active Connections</span>
            <span className={styles.metricValue}>{lobbyMetrics.connections}</span>
          </div>
          <div className={styles.metric}>
            <span className={styles.metricLabel}>Last Sync</span>
            <span className={styles.metricValue}>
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
