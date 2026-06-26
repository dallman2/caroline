export interface LogPayload {
  level: 'info' | 'error' | 'warn' | 'debug';
  message: string;
  service: string;
  timestamp: string;
  trace_id?: string;
  span_id?: string;
  correlation_id?: string;
  lobby_id?: string;
  user_id?: string;
  userId?: string; // Adding camelCase to match DB field names in some contexts
  extra?: Record<string, unknown>;
  error?: {
    message: string;
    stack?: string;
    code?: string;
  };
  [key: string]: unknown;
}

export type LogLevel = LogPayload['level'];
