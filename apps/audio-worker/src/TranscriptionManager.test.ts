// @low-signal: mocks ioredis boundary (vi.mock('ioredis')), opus, wavefile
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { TranscriptionManager } from './TranscriptionManager';
import type { AssemblyAIProvider } from './AssemblyAIProvider';

vi.mock('ioredis', () => ({
  default: vi.fn(function() {
    return {
      publish: vi.fn().mockResolvedValue(undefined),
      xadd: vi.fn().mockResolvedValue('stream-id'),
      subscribe: vi.fn().mockResolvedValue(undefined),
      on: vi.fn(),
      quit: vi.fn().mockResolvedValue(undefined),
    };
  }),
}));

vi.mock('@discordjs/opus', () => ({
  OpusEncoder: vi.fn(),
}));

vi.mock('wavefile', () => ({
  WaveFile: vi.fn().mockImplementation(function() {
    return {
      fromScratch: vi.fn(),
      toBuffer: vi.fn().mockReturnValue(Buffer.from([82, 73, 70, 70])),
    };
  }),
}));

vi.mock('./metrics', () => ({
  activeTranscriptions: { inc: vi.fn(), dec: vi.fn() },
  rtpPacketsReceived: { inc: vi.fn() },
  rtpParseErrors: { inc: vi.fn() },
  decodingDuration: { startTimer: vi.fn(() => vi.fn()) },
  utteranceLatency: { observe: vi.fn() },
  transcriptionErrors: { inc: vi.fn() },
}));

describe('TranscriptionManager — speaker field in Redis', () => {
  let manager: TranscriptionManager;
  let mockProvider: { transcribeChunk: ReturnType<typeof vi.fn> };
  let redisMock: { publish: ReturnType<typeof vi.fn>; xadd: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    mockProvider = {
      transcribeChunk: vi.fn().mockResolvedValue([{
        text: 'hello world',
        confidence: 0.99,
        participantId: 'user-a',
        speaker: 'user-a',
        lobbyId: 'lobby-1',
        timestamp: 1234567890123,
        isFinal: true,
      }]),
    };

    manager = new TranscriptionManager(mockProvider as unknown as AssemblyAIProvider);

    // Get the Redis instance created in the constructor
    const ioredis = await import('ioredis');
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const instance = ((ioredis as any).default as any).mock?.results?.[0]?.value;
    if (instance) {
      redisMock = instance;
    } else {
      redisMock = {
        publish: vi.fn().mockResolvedValue(undefined),
        xadd: vi.fn().mockResolvedValue('stream-id'),
      };
    }
  });

  it('includes speaker field in Redis publish payload', async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const mgr = manager as any;

    // Generate enough non-zero PCM data to pass the silence gate.
    // 48kHz stereo, 16-bit: each sample = 4 bytes (L+R int16).
    // Need DOWNSAMPLE_STRIDE bytes per sample: 3 * 4 = 12.
    // Create 1 second worth: 48000 * 4 = 192000 bytes of non-zero audio.
    const pcmBuf = Buffer.alloc(192000);
    for (let i = 0; i < pcmBuf.length; i += 4) {
      pcmBuf.writeInt16LE(5000, i);     // left channel
      pcmBuf.writeInt16LE(5000, i + 2); // right channel
    }

    mgr.activeTranscriptionsMap.set('producer-1', {
      buffer: [pcmBuf],
      lastEmitTime: 0,
      lobbyId: 'lobby-1',
      participantId: 'user-a',
      udpSocket: { on: vi.fn(), close: vi.fn(), address: () => ({ address: '0.0.0.0', port: 0 }) },
      decoder: { decode: vi.fn() },
    });

    await mgr.emitChunk('producer-1');

    // Check that publish was called with JSON containing speaker
    expect(redisMock.publish).toHaveBeenCalledWith(
      'transcription:utterance',
      expect.stringContaining('"speaker":"user-a"')
    );
  });

  it('includes speaker field in Redis XADD stream entry', async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const mgr = manager as any;

    const pcmBuf = Buffer.alloc(192000);
    for (let i = 0; i < pcmBuf.length; i += 4) {
      pcmBuf.writeInt16LE(5000, i);
      pcmBuf.writeInt16LE(5000, i + 2);
    }

    mgr.activeTranscriptionsMap.set('producer-1', {
      buffer: [pcmBuf],
      lastEmitTime: 0,
      lobbyId: 'lobby-1',
      participantId: 'user-a',
      udpSocket: { on: vi.fn(), close: vi.fn(), address: () => ({ address: '0.0.0.0', port: 0 }) },
      decoder: { decode: vi.fn() },
    });

    await mgr.emitChunk('producer-1');

    expect(redisMock.xadd).toHaveBeenCalledWith(
      expect.stringContaining('lobby:lobby-1:stream'),
      'MAXLEN', '~', '10000', '*',
      'userId', 'user-a',
      'speaker', 'user-a',
      'type', 'transcript',
      'content', 'hello world',
      'timestamp', expect.any(String),
    );
  });
});
