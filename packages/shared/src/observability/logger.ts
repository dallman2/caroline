import type { LogLevel, LogPayload } from './types';

// Node/browser dual-environment: process exists at runtime in Node;
// TypeScript resolves this declare across all composite build consumers.
declare const process: { env?: Record<string, string | undefined> } | undefined;

interface CorrelationProviderResult {
  correlationId?: string;
  userId?: string;
  lobbyId?: string;
}

type CorrelationProvider = () => CorrelationProviderResult | undefined;

let correlationProvider: CorrelationProvider | null = null;

/**
 * Registers a correlation context provider (called by the Node.js-only
 * correlation module). The browser bundle never calls this, so no
 * AsyncLocalStorage dependency is loaded in the browser.
 */
export function setCorrelationProvider(provider: CorrelationProvider): void {
  correlationProvider = provider;
}

const serviceName = (typeof process !== 'undefined' && process.env?.['SERVICE_NAME']) || 'unknown-service';

const LEVEL_HIERARCHY: Record<LogLevel, number> = {
  error: 0,
  warn: 1,
  info: 2,
  debug: 3,
};

const configuredLevel = ((typeof process !== 'undefined' && process.env?.['LOG_LEVEL']) || 'debug').toLowerCase() as LogLevel;
const minLevel = LEVEL_HIERARCHY[configuredLevel] ?? 3;

function shouldLog(level: LogLevel): boolean {
  return LEVEL_HIERARCHY[level] <= minLevel;
}

export const logger = {
  info: (message: string, context: Partial<LogPayload> = {}) => log('info', message, context),
  error: (message: string, context: Partial<LogPayload> = {}) => log('error', message, context),
  warn: (message: string, context: Partial<LogPayload> = {}) => log('warn', message, context),
  debug: (message: string, context: Partial<LogPayload> = {}) => log('debug', message, context),
};

function log(level: LogLevel, message: string, context: Partial<LogPayload>) {
  if (!shouldLog(level)) return;

  const payload: LogPayload = {
    level,
    message,
    service: serviceName,
    timestamp: new Date().toISOString(),
    ...context,
  };

  // Inject correlation_id from registered provider if available (Node.js only)
  if (correlationProvider) {
    const corrCtx = correlationProvider();
    if (corrCtx) {
      if (corrCtx.correlationId && !payload.correlation_id) {
        payload.correlation_id = corrCtx.correlationId;
      }
      if (corrCtx.userId && !payload.user_id) {
        payload.user_id = corrCtx.userId;
      }
      if (corrCtx.lobbyId && !payload.lobby_id) {
        payload.lobby_id = corrCtx.lobbyId;
      }
    }
  }

  if (context.error instanceof Error) {
    payload.error = {
      message: context.error.message,
      stack: context.error.stack,
    };
  }

  const output = JSON.stringify(payload);

  switch (level) {
    case 'error':
      // eslint-disable-next-line no-restricted-syntax -- this IS the logger implementation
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
