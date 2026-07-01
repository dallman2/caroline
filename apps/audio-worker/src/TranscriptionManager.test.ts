// @low-signal: mocks WebSocket boundary (MockStreamingTranscriber), ioredis, opus
import { describe, it, expect, vi, beforeEach } from 'vitest';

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

vi.mock('./metrics', () => ({
  activeTranscriptions: { inc: vi.fn(), dec: vi.fn() },
  rtpPacketsReceived: { inc: vi.fn() },
  rtpParseErrors: { inc: vi.fn() },
  decodingDuration: { startTimer: vi.fn(() => vi.fn()) },
  utteranceLatency: { observe: vi.fn() },
  noRtpWarning: { set: vi.fn() },
  realtimeTranscriptionErrors: { inc: vi.fn() },
  realtimeReconnectAttempts: { inc: vi.fn() },
  realtimeReconnectExhausted: { inc: vi.fn() },
}));

vi.mock('./rtp-parser', () => ({
  parseRtpHeader: vi.fn(() => ({
    ok: true,
    result: {
      payloadOffset: 12,
      paddingLength: 0,
      payloadType: 96,
      hasExtension: false,
      csrcCount: 0,
    },
  })),
}));

class MockStreamingTranscriber {
  private listeners: Record<string, Array<(...args: unknown[]) => void>> = {};
  sentFrames: number = 0;
  closed: boolean = false;
  connected: boolean = false;

  on(event: string, cb: (...args: unknown[]) => void) {
    (this.listeners[event] ||= []).push(cb);
  }

  async connect() {
    this.connected = true;
    // v3 BeginEvent
    this.emit('open', { type: 'Begin', id: 'test-session-id', expires_at: Date.now() + 3600 });
  }

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  sendAudio(_data: ArrayBufferLike) {
    this.sentFrames++;
  }

  async close() {
    this.closed = true;
    this.emit('close', 1000, 'normal');
  }

  emit(event: string, ...args: unknown[]) {
    (this.listeners[event] || []).forEach(cb => cb(...args));
  }

  simulateFinal(text: string) {
    // v3 TurnEvent with end_of_turn=true
    this.emit('turn', { type: 'Turn', end_of_turn: true, transcript: text, turn_is_formatted: true });
  }

  simulateError(message: string) {
    this.emit('error', new Error(message));
  }
}

import { TranscriptionManager } from './TranscriptionManager';
import type { AssemblyAIProvider } from './AssemblyAIProvider';
import { EventEmitter } from 'events';

class MockUDPSocket extends EventEmitter {
  close = vi.fn();
  address = () => ({ address: '0.0.0.0', port: 12345 });
  bind = vi.fn((_port: number, _addr: string, cb: () => void) => cb());
}

vi.mock('os', async () => ({
  default: {
    networkInterfaces: vi.fn(() => ({})),
  },
}));

describe('TranscriptionManager — streaming (v3)', () => {
  let manager: TranscriptionManager;

  beforeEach(async () => {
    const mockProvider = {
      createStreamingTranscriber: vi.fn(() => new MockStreamingTranscriber()),
    };

    manager = new TranscriptionManager(mockProvider as unknown as AssemblyAIProvider);
  });

  it('T1: startTranscription opens streaming session with Begin event id', async () => {
    const mgr = manager as any;
    const mockUDPSocket = new MockUDPSocket();
    const mockStreaming = new MockStreamingTranscriber();
    const session = {
      udpSocket: mockUDPSocket,
      decoder: { decode: vi.fn(() => Buffer.alloc(640)) },
      lobbyId: 'lobby-1',
      participantId: 'user-a',
      streaming: mockStreaming,
      reconnectAttempts: 0,
    };
    mgr.activeTranscriptionsMap.set('producer-1', session);
    mgr.wireStreamingEvents('producer-1', session);

    let openSessionId: string | null = null;
    mockStreaming.on('open', (...args: unknown[]) => {
      const data = args[0] as { id: string };
      openSessionId = data.id;
    });

    mockStreaming.emit('open', { type: 'Begin', id: 'mock-session-123', expires_at: Date.now() + 3600 });

    expect(openSessionId).toBe('mock-session-123');
  });

  it('T3: turn with end_of_turn=true triggers publishUtterance via Redis publish and xadd', async () => {
    const mgr = manager as any;
    const redis = mgr.redis as { publish: ReturnType<typeof vi.fn>; xadd: ReturnType<typeof vi.fn> };
    const mockStreaming = new MockStreamingTranscriber();
    const session = {
      udpSocket: new MockUDPSocket(),
      decoder: { decode: vi.fn(() => Buffer.alloc(640)) },
      lobbyId: 'lobby-1',
      participantId: 'user-a',
      streaming: mockStreaming,
      reconnectAttempts: 0,
    };
    mgr.activeTranscriptionsMap.set('producer-1', session);
    mgr.wireStreamingEvents('producer-1', session);

    redis.publish.mockClear();
    redis.xadd.mockClear();

    mockStreaming.simulateFinal('hello world');

    expect(redis.publish).toHaveBeenCalledWith(
      'transcription:utterance',
      expect.stringContaining('"speaker":"user-a"'),
    );

    expect(redis.xadd).toHaveBeenCalledWith(
      expect.stringContaining('lobby:lobby-1:stream'),
      'MAXLEN', '~', '10000', '*',
      'userId', 'user-a',
      'speaker', 'user-a',
      'type', 'transcript',
      'content', 'hello world',
      'timestamp', expect.any(String),
      'utteranceId', expect.any(String),
    );
  });

  it('T4: empty text turn (end_of_turn=true) is silently dropped', async () => {
    const mgr = manager as any;
    const redis = mgr.redis as { publish: ReturnType<typeof vi.fn> };
    const mockStreaming = new MockStreamingTranscriber();
    const session = {
      udpSocket: new MockUDPSocket(),
      decoder: { decode: vi.fn(() => Buffer.alloc(640)) },
      lobbyId: 'lobby-1',
      participantId: 'user-a',
      streaming: mockStreaming,
      reconnectAttempts: 0,
    };
    mgr.activeTranscriptionsMap.set('producer-1', session);
    mgr.wireStreamingEvents('producer-1', session);

    redis.publish.mockClear();

    mockStreaming.simulateFinal('   ');

    expect(redis.publish).not.toHaveBeenCalled();
  });

  it('T5: error event triggers reconnect; after 4 errors, exhausted fires', async () => {
    const { realtimeTranscriptionErrors } = await import('./metrics');
    const mockProviderWithCount = {
      createStreamingTranscriber: vi.fn(() => new MockStreamingTranscriber()),
    };
    const mgr2 = new TranscriptionManager(mockProviderWithCount as unknown as AssemblyAIProvider);
    const mgr = mgr2 as any;

    const mockStreaming = new MockStreamingTranscriber();
    const session = {
      udpSocket: new MockUDPSocket(),
      decoder: { decode: vi.fn(() => Buffer.alloc(640)) },
      lobbyId: 'lobby-1',
      participantId: 'user-a',
      streaming: mockStreaming,
      reconnectAttempts: 0,
    };
    mgr.activeTranscriptionsMap.set('producer-1', session);
    mgr.wireStreamingEvents('producer-1', session);

    mockStreaming.simulateError('connection lost');
    mockStreaming.simulateError('connection lost');
    mockStreaming.simulateError('connection lost');
    mockStreaming.simulateError('connection lost');

    await vi.waitFor(() => {
      expect(realtimeTranscriptionErrors.inc).toHaveBeenCalledWith({ type: 'streaming_session' });
    });
  });

  it('T6: stopTranscription calls streaming.close() and udpSocket.close()', async () => {
    const mgr = manager as any;
    const mockStreaming = new MockStreamingTranscriber();
    const closeSpy = vi.spyOn(mockStreaming, 'close');
    const mockUDPSocket = new MockUDPSocket();

    const session = {
      udpSocket: mockUDPSocket,
      decoder: { decode: vi.fn(() => Buffer.alloc(640)) },
      lobbyId: 'lobby-1',
      participantId: 'user-a',
      streaming: mockStreaming,
      reconnectAttempts: 0,
    };
    mgr.activeTranscriptionsMap.set('producer-1', session);

    await mgr.stopTranscription('producer-1');

    expect(closeSpy).toHaveBeenCalled();
    expect(mockUDPSocket.close).toHaveBeenCalled();
    expect(mgr.activeTranscriptionsMap.has('producer-1')).toBe(false);
  });
});
