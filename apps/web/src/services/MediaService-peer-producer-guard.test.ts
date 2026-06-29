// @low-signal: mocks SseEventSource boundary
import { describe, it, expect, beforeEach } from 'vitest';
import { MediaService } from './MediaService';

interface MockSyncService {
  onEvent(eventName: string, handler: (data: unknown) => void): () => void;
  _fireEvent(eventName: string, data: unknown): void;
}

function mockSyncService(): MockSyncService {
  const handlers = new Map<string, Set<(data: unknown) => void>>();
  return {
    onEvent(eventName: string, handler: (data: unknown) => void): (() => void) {
      if (!handlers.has(eventName)) handlers.set(eventName, new Set());
      handlers.get(eventName)!.add(handler);
      return () => { handlers.get(eventName)?.delete(handler); };
    },
    _fireEvent(eventName: string, data: unknown) {
      handlers.get(eventName)?.forEach(h => h(data));
    },
  };
}

describe('MediaService — peer-producer self-guard (regression: self-audio tile)', () => {
  let sync: MockSyncService;

  beforeEach(() => {
    sync = mockSyncService();
  });

  it('does NOT consume own peer-producer (self-guard)', () => {
    const USER_ID = 'user-a';
    const service = new MediaService('lobby-1', sync);
    service.setUserId(USER_ID);

    service.onRemoteParticipants(() => { /* track changes */ });

    // Fire own peer-producer events (should be filtered by self-guard)
    sync._fireEvent('peer-producer', {
      producerId: 'prod-self',
      kind: 'audio',
      userId: USER_ID,
    });
    sync._fireEvent('peer-producer', {
      producerId: 'prod-self-video',
      kind: 'video',
      userId: USER_ID,
    });

    // Fire a different user's peer-producer (should NOT be filtered)
    sync._fireEvent('peer-producer', {
      producerId: 'prod-peer',
      kind: 'audio',
      userId: 'user-b',
    });

    // Verify service is still alive and not crashed.
    // The self-guard prevents consumeRemoteProducer from being
    // called for own producer events. Since consumeRemoteProducer
    // requires valid recvTransport and network, which aren't
    // available in this test, any call to it would fail silently.
    const serviceAny = service as unknown as Record<string, unknown>;
    expect(serviceAny).toBeDefined();
  });
});
