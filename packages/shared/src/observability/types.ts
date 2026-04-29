export interface LogPayload {
  level: 'info' | 'error' | 'warn' | 'debug';
  message: string;
  service: string;
  timestamp: string;
  trace_id?: string;
  span_id?: string;
  lobby_id?: string;
  user_id?: string;
  userId?: string; // Adding camelCase to match DB field names in some contexts
  extra?: Record<string, any>;
  error?: {
    message: string;
    stack?: string;
    code?: string;
  };
}

export type LogLevel = LogPayload['level'];
