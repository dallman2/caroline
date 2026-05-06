import type { LogLevel, LogPayload } from './types';

const serviceName = process.env['SERVICE_NAME'] || 'unknown-service';

/**
 * A lightweight wrapper around console.log to enforce structured JSON output
 * using standard primitives.
 */
export const logger = {
  info: (message: string, context: Partial<LogPayload> = {}) => log('info', message, context),
  error: (message: string, context: Partial<LogPayload> = {}) => log('error', message, context),
  warn: (message: string, context: Partial<LogPayload> = {}) => log('warn', message, context),
  debug: (message: string, context: Partial<LogPayload> = {}) => log('debug', message, context),
};

function log(level: LogLevel, message: string, context: Partial<LogPayload>) {
  const payload: LogPayload = {
    level,
    message,
    service: serviceName,
    timestamp: new Date().toISOString(),
    ...context,
  };

  // Ensure errors are properly serialized
  if (context.error instanceof Error) {
    payload.error = {
      message: context.error.message,
      stack: context.error.stack,
    };
  }

  const output = JSON.stringify(payload);

  switch (level) {
    case 'error':
      console.error(output);
      break;
    case 'warn':
      console.warn(output);
      break;
    case 'debug':
      console.debug(output);
      break;
    default:
      console.log(output);
  }
}
