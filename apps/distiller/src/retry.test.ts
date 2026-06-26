import { describe, it, expect, vi, beforeEach } from 'vitest';
import { applyDistillationBatch } from './index';

describe('applyDistillationBatch', () => {
  let mockRedis: {
    xack: ReturnType<typeof vi.fn>;
  };
  let mockFetch: ReturnType<typeof vi.fn>;

  const lobbyId = 'test-lobby';
  const parsedCalls = [{ name: 'create_concept', args: { intent: 'test', _type: 'text', x: 0, y: 0, shapeId: 'a' } }];
  const entryIds = ['stream-1', 'stream-2'];

  beforeEach(() => {
    mockRedis = {
      xack: vi.fn().mockResolvedValue(1),
    };
    mockFetch = vi.fn();
    vi.stubGlobal('fetch', mockFetch);
  });

  it('XACKs entries on success', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      text: () => Promise.resolve(''),
    });

    await applyDistillationBatch(mockRedis as any, lobbyId, parsedCalls, entryIds, 'http://localhost:4050', 'secret');

    expect(mockRedis.xack).toHaveBeenCalledWith(
      'lobby:test-lobby:stream',
      'distiller',
      'stream-1',
      'stream-2'
    );
  });

  it('does NOT XACK on backend failure', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 500,
      text: () => Promise.resolve('Internal Server Error'),
    });

    await applyDistillationBatch(mockRedis as any, lobbyId, parsedCalls, entryIds, 'http://localhost:4050', 'secret');

    expect(mockRedis.xack).not.toHaveBeenCalled();
  });

  it('does NOT XACK on 400 backend response', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 400,
      text: () => Promise.resolve('No valid tool calls provided'),
    });

    await applyDistillationBatch(mockRedis as any, lobbyId, parsedCalls, entryIds, 'http://localhost:4050', 'secret');

    expect(mockRedis.xack).not.toHaveBeenCalled();
  });

  it('posts correct payload to backend with entry IDs', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      text: () => Promise.resolve(''),
    });

    await applyDistillationBatch(mockRedis as any, lobbyId, parsedCalls, entryIds, 'http://localhost:4050', 'secret');

    expect(mockFetch).toHaveBeenCalledWith(
      'http://localhost:4050/api/v1/internal/distiller/lobby/test-lobby/distill',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          'Content-Type': 'application/json',
          'x-distiller-psk': 'secret',
        }),
        body: JSON.stringify({ toolCalls: parsedCalls }),
      })
    );
  });

  it('handles empty entry IDs array', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      text: () => Promise.resolve(''),
    });

    await applyDistillationBatch(mockRedis as any, lobbyId, parsedCalls, [], 'http://localhost:4050', 'secret');

    // ackEntries short-circuits on empty array, so xack should not be called
    // but we can still verify the function doesn't throw
    expect(mockFetch).toHaveBeenCalled();
  });
});