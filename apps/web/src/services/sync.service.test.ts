import { describe, it, expect, vi, beforeEach } from 'vitest';
import { AutomergeSyncService } from './sync.service';
import { AuthService } from './auth.service';

describe('AutomergeSyncService', () => {
  const LOBBY_ID = 'test-lobby';
  let syncService: AutomergeSyncService;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(AuthService, 'getToken').mockReturnValue('test-token');
    syncService = new AutomergeSyncService(LOBBY_ID);
  });

  it('should connect to SSE with token', () => {
    syncService.connect();
    // @ts-expect-error - accessing private eventSource for testing
    const es = syncService.eventSource;
    expect(es).not.toBeNull();
    if (es) {
      expect(es.url).toContain(`/api/v1/sync/lobby/${LOBBY_ID}/connect?token=test-token`);
    }
  });

  it('should handle disconnect', () => {
    syncService.connect();
    // @ts-expect-error - accessing private eventSource for testing
    const es = syncService.eventSource;
    syncService.disconnect();
    if (es) {
      expect(es.close).toHaveBeenCalled();
    }
  });
});
