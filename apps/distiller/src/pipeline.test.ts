import { describe, it, expect, vi } from 'vitest';
import { mergeTranscripts, fetchLobbyBuffer } from '@caroline/shared/node';

describe('Distiller Pipeline Sub-Functions', () => {
  describe('mergeTranscripts', () => {
    it('merges consecutive transcripts from same user', () => {
      const entries = [
        { id: '1', userId: 'user-a', type: 'transcript', content: 'Hello', timestamp: '1' },
        { id: '2', userId: 'user-a', type: 'transcript', content: 'world', timestamp: '2' },
        { id: '3', userId: 'user-b', type: 'transcript', content: 'Hi there', timestamp: '3' },
      ] as any;

      const merged = mergeTranscripts(entries);
      expect(merged).toHaveLength(2);
      expect(merged[0]!.content).toBe('Hello world');
      expect(merged[0]!.userId).toBe('user-a');
      expect(merged[1]!.content).toBe('Hi there');
      expect(merged[1]!.userId).toBe('user-b');
    });

    it('skips non-transcript type entries', () => {
      const entries = [
        { id: '1', userId: 'user-a', type: 'cursor', content: '...' },
        { id: '2', userId: 'user-a', type: 'transcript', content: 'Hello', timestamp: '2' },
      ] as any;

      const merged = mergeTranscripts(entries);
      expect(merged).toHaveLength(1);
      expect(merged[0]!.content).toBe('Hello');
    });

    it('returns empty array for no transcripts', () => {
      const merged = mergeTranscripts([{ id: '1', type: 'cursor' }] as any);
      expect(merged).toHaveLength(0);
    });
  });

  describe('fetchLobbyBuffer', () => {
    it('reads entries via XREADGROUP and parses them', async () => {
      const mockRedis = {
        xreadgroup: vi.fn().mockResolvedValue([
          [
            'lobby:test-lobby:stream',
            [
              ['1-0', ['userId', 'user-a', 'type', 'transcript', 'content', 'hello', 'timestamp', '1']],
              ['2-0', ['userId', 'user-b', 'type', 'transcript', 'content', 'world', 'timestamp', '2']],
            ],
          ],
        ]),
      };

      const buffer = await fetchLobbyBuffer(mockRedis as any, 'test-lobby');
      expect(buffer).toHaveLength(2);
      expect(buffer[0]!.id).toBe('1-0');
      expect(buffer[0]!.userId).toBe('user-a');
      expect(buffer[0]!.content).toBe('hello');
      expect(buffer[1]!.id).toBe('2-0');
      expect(buffer[1]!.userId).toBe('user-b');
      expect(buffer[1]!.content).toBe('world');

      expect(mockRedis.xreadgroup).toHaveBeenCalledWith(
        'GROUP', 'distiller', expect.any(String),
        'COUNT', 100,
        'BLOCK', 5000,
        'STREAMS', 'lobby:test-lobby:stream', '>'
      );
    });

    it('returns empty buffer when xreadgroup returns empty', async () => {
      const mockRedis = {
        xreadgroup: vi.fn().mockResolvedValue(null),
      };

      const buffer = await fetchLobbyBuffer(mockRedis as any, 'test-lobby');
      expect(buffer).toHaveLength(0);

      expect(mockRedis.xreadgroup).toHaveBeenCalledWith(
        'GROUP', 'distiller', expect.any(String),
        'COUNT', 100,
        'BLOCK', 5000,
        'STREAMS', 'lobby:test-lobby:stream', '>'
      );
    });
  });
});
