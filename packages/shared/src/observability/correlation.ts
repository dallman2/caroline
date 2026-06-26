import { AsyncLocalStorage } from 'node:async_hooks';
import { setCorrelationProvider } from './logger';

interface CorrelationContext {
  correlationId: string;
  userId?: string;
  lobbyId?: string;
}

const storage = new AsyncLocalStorage<CorrelationContext>();

// Register with the logger so it can inject correlation context into log events.
// The logger module itself has no dependency on this Node.js-only module,
// so the browser bundle never loads it.
setCorrelationProvider(getCorrelationContext);

export function getCorrelationContext(): CorrelationContext | undefined {
  return storage.getStore();
}

export function getCorrelationId(): string | undefined {
  return storage.getStore()?.correlationId;
}

export function getCorrelationUserId(): string | undefined {
  return storage.getStore()?.userId;
}

export function getCorrelationLobbyId(): string | undefined {
  return storage.getStore()?.lobbyId;
}

export function runWithCorrelation<T>(
  context: CorrelationContext,
  fn: () => T
): T {
  return storage.run(context, fn);
}

export function setCorrelationField(key: 'userId' | 'lobbyId', value: string): void {
  const ctx = storage.getStore();
  if (ctx) {
    ctx[key] = value;
  }
}
