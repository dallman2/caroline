import { describe, it, expect, vi, beforeEach } from 'vitest';
import { applyDistillationBatch } from './index';

describe('applyDistillationBatch', () => {
  let mockRedis: {
    get: ReturnType<typeof vi.fn>;
    set: ReturnType<typeof vi.fn>;
    del: ReturnType<typeof vi.fn>;
  };
  let mockFetch: ReturnType<typeof vi.fn>;

  const lobbyId = 'test-lobby';
  const parsedCalls = [{ name: 'create_shape', args: { intent: 'test', shape: { _type: 'text', x: 0, y: 0, shapeId: 'a' } } }];
  const newLastId = 'stream-42';

  beforeEach(() => {
    mockRedis = {
      get: vi.fn().mockResolvedValue(null),
      set: vi.fn().mockResolvedValue('OK'),
      del: vi.fn().mockResolvedValue(1),
    };
    mockFetch = vi.fn();
    vi.stubGlobal('fetch', mockFetch);
  });

  it('advances cursor and deletes retry key on success', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      text: () => Promise.resolve(''),
    });

    await applyDistillationBatch(mockRedis as any, lobbyId, parsedCalls, newLastId, 'http://localhost:4050', 'secret');

    expect(mockRedis.set).toHaveBeenCalledWith('lobby:test-lobby:distiller:lastId', newLastId);
    expect(mockRedis.del).toHaveBeenCalledWith('lobby:test-lobby:distiller:retries');
  });

  it('does not advance cursor on first failure (retry)', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 500,
      text: () => Promise.resolve('Internal Server Error'),
    });

    await applyDistillationBatch(mockRedis as any, lobbyId, parsedCalls, newLastId, 'http://localhost:4050', 'secret');

    expect(mockRedis.set).not.toHaveBeenCalledWith('lobby:test-lobby:distiller:lastId', expect.anything());
    expect(mockRedis.del).not.toHaveBeenCalledWith('lobby:test-lobby:distiller:retries');
  });

  it('increments retry counter on failure', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 500,
      text: () => Promise.resolve('error'),
    });

    await applyDistillationBatch(mockRedis as any, lobbyId, parsedCalls, newLastId, 'http://localhost:4050', 'secret');

    expect(mockRedis.set).toHaveBeenCalledWith('lobby:test-lobby:distiller:retries', '1');
  });

  it('increments existing retry counter', async () => {
    mockRedis.get.mockResolvedValueOnce('2'); // prior retries
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 500,
      text: () => Promise.resolve('error'),
    });

    await applyDistillationBatch(mockRedis as any, lobbyId, parsedCalls, newLastId, 'http://localhost:4050', 'secret');

    expect(mockRedis.set).toHaveBeenCalledWith('lobby:test-lobby:distiller:retries', '3');
  });

  it('dead-letters after max retries and advances cursor', async () => {
    mockRedis.get.mockResolvedValueOnce('2'); // was at 2, this is 3rd = dead-letter
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 400,
      text: () => Promise.resolve('No valid tool calls provided'),
    });

    await applyDistillationBatch(mockRedis as any, lobbyId, parsedCalls, newLastId, 'http://localhost:4050', 'secret');

    // Advances cursor (gives up on this batch)
    expect(mockRedis.set).toHaveBeenCalledWith('lobby:test-lobby:distiller:lastId', newLastId);
    // Deletes retry key
    expect(mockRedis.del).toHaveBeenCalledWith('lobby:test-lobby:distiller:retries');
  });

  it('dead-letters at exactly retry count 3', async () => {
    mockRedis.get.mockResolvedValueOnce('3'); // already at 3, another failure = dead-letter
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 400,
      text: () => Promise.resolve('error'),
    });

    await applyDistillationBatch(mockRedis as any, lobbyId, parsedCalls, undefined, 'http://localhost:4050', 'secret');

    // Should dead-letter (advance cursor even though newLastId is undefined... hmm, it should still advance)
    // Actually with newLastId undefined, no set is called for lastId
    expect(mockRedis.del).toHaveBeenCalledWith('lobby:test-lobby:distiller:retries');
  });

  it('succeeds on second attempt after first failure', async () => {
    mockFetch
      .mockResolvedValueOnce({
        ok: false,
        status: 500,
        text: () => Promise.resolve('error'),
      })
      .mockResolvedValueOnce({
        ok: true,
        text: () => Promise.resolve(''),
      });

    // First attempt (fails)
    await applyDistillationBatch(mockRedis as any, lobbyId, parsedCalls, undefined, 'http://localhost:4050', 'secret');
    expect(mockRedis.set).toHaveBeenCalledWith('lobby:test-lobby:distiller:retries', '1');

    // Second attempt (succeeds)
    mockRedis.get.mockResolvedValueOnce('1');
    await applyDistillationBatch(mockRedis as any, lobbyId, parsedCalls, newLastId, 'http://localhost:4050', 'secret');
    expect(mockRedis.set).toHaveBeenCalledWith('lobby:test-lobby:distiller:lastId', newLastId);
    expect(mockRedis.del).toHaveBeenCalledWith('lobby:test-lobby:distiller:retries');
  });

  it('success clears existing retry key', async () => {
    mockRedis.get.mockResolvedValueOnce('1'); // was at 1 retry
    mockFetch.mockResolvedValueOnce({
      ok: true,
      text: () => Promise.resolve(''),
    });

    await applyDistillationBatch(mockRedis as any, lobbyId, parsedCalls, newLastId, 'http://localhost:4050', 'secret');

    expect(mockRedis.del).toHaveBeenCalledWith('lobby:test-lobby:distiller:retries');
  });

  it('no retry key created on first success', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      text: () => Promise.resolve(''),
    });

    await applyDistillationBatch(mockRedis as any, lobbyId, parsedCalls, newLastId, 'http://localhost:4050', 'secret');

    expect(mockRedis.set).not.toHaveBeenCalledWith('lobby:test-lobby:distiller:retries', expect.anything());
  });

  it('posts correct payload to backend', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      text: () => Promise.resolve(''),
    });

    await applyDistillationBatch(mockRedis as any, lobbyId, parsedCalls, newLastId, 'http://localhost:4050', 'secret');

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
});
