import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MediaService } from '../MediaService';
import fs from 'fs';
import path from 'path';

const mockProducer = {
  id: 'test-producer-id',
  pause: vi.fn().mockResolvedValue(undefined),
  resume: vi.fn().mockResolvedValue(undefined),
  close: vi.fn(),
  track: { stop: vi.fn() },
  rtpParameters: {
    codecs: [{ mimeType: 'audio/opus', payloadType: 100, clockRate: 48000, channels: 2 }]
  }
};

vi.mock('mediasoup-client', () => {
  return {
    Device: vi.fn().mockImplementation(function() {
      return {
        load: vi.fn().mockResolvedValue(undefined),
        createSendTransport: vi.fn().mockReturnValue({
          id: 'test-transport-id',
          on: (event: string, cb: (...args: unknown[]) => void) => {
            if (event === 'connect') cb({ dtlsParameters: {} }, () => {}, () => {});
            if (event === 'produce') cb({ kind: 'audio', rtpParameters: mockProducer.rtpParameters, appData: {} }, () => {}, () => {});
          },
          produce: vi.fn().mockResolvedValue(mockProducer),
          close: vi.fn(),
        }),
        createRecvTransport: vi.fn().mockReturnValue({
          id: 'recv-transport-id',
          on: (event: string, cb: (...args: unknown[]) => void) => {
            if (event === 'connect') cb({ dtlsParameters: {} }, () => {}, () => {});
          },
          consume: vi.fn().mockResolvedValue({
            id: 'consumer-id',
            producerId: 'remote-producer-id',
            kind: 'video',
            track: {},
            close: vi.fn(),
            on: vi.fn(),
          }),
          close: vi.fn(),
        }),
      };
    })
  };
});

vi.mock('axios', () => ({
  default: {
    get: vi.fn().mockResolvedValue({ data: {} }),
    post: vi.fn().mockResolvedValue({ data: { id: 'test-id' } }),
  },
}));

const mockAudioTrack = {
  label: 'mock-mic',
  enabled: true,
  muted: false,
  readyState: 'live',
  kind: 'audio',
  clone: vi.fn().mockReturnThis(),
  stop: vi.fn(),
};

const mockVideoTrack = {
  label: 'mock-cam',
  enabled: true,
  muted: false,
  readyState: 'live',
  kind: 'video',
  clone: vi.fn().mockReturnThis(),
  stop: vi.fn(),
};

const mockAudioStream = {
  getAudioTracks: () => [mockAudioTrack],
  getVideoTracks: () => [],
  getTracks: () => [mockAudioTrack],
};

const mockVideoStream = {
  getAudioTracks: () => [],
  getVideoTracks: () => [mockVideoTrack],
  getTracks: () => [mockVideoTrack],
};

let callCount = 0;
Object.defineProperty(global.navigator, 'mediaDevices', {
  value: {
    getUserMedia: vi.fn().mockImplementation(() => {
      callCount++;
      return Promise.resolve(callCount === 1 ? mockAudioStream : mockVideoStream);
    }),
  },
  configurable: true,
});

const LOBBY_ID = 'e2e-test-lobby';

describe('Audio Pipeline E2E (Simulated)', () => {
  beforeEach(() => {
    callCount = 0;
  });

  it('should process audio data and simulate the flow to transcription', async () => {
    const service = new MediaService(LOBBY_ID);
    
    let transcriptionReceived: { text: string } | null = null;
    service.onTranscript((ev) => {
      transcriptionReceived = ev;
    });

    await service.start();

    const EventSourceMock = (global as any).EventSource;
    const mockSSE = EventSourceMock.instances[0];
    
    expect(mockSSE).toBeDefined();

    const utteranceEvent = new MessageEvent('utterance', {
      data: JSON.stringify({
        text: 'Hello, test, test extraction, hello.',
        isFinal: true,
        participantId: 'test-user',
        timestamp: new Date().toISOString()
      })
    });

    const listener = mockSSE.listeners['utterance'];
    if (listener) {
      listener(utteranceEvent);
    }

    expect(transcriptionReceived).not.toBeNull();
    expect(transcriptionReceived!.text).toBe('Hello, test, test extraction, hello.');
    
    service.stop();
  });

  it('should correctly read the test-audio.wav file (sanity check)', () => {
    const audioPath = path.resolve(__dirname, 'test-assets/test-audio.wav');
    const buffer = fs.readFileSync(audioPath);
    expect(buffer.length).toBeGreaterThan(0);
  });
});
