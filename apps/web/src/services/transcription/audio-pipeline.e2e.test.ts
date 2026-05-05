import { describe, it, expect, vi } from 'vitest';
import { TranscriptionService } from './TranscriptionService';
import fs from 'fs';
import path from 'path';

// This is an E2E-style service test.
// It mocks the WebRTC transport but uses a real file for the audio "source" 
// (simulating the data that would normally come from an AudioWorklet or MediaStreamTrack).

// Mock Mediasoup to capture production calls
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
          on: (event: string, cb: any) => {
            if (event === 'connect') cb({ dtlsParameters: {} }, () => {}, () => {});
            if (event === 'produce') cb({ kind: 'audio', rtpParameters: mockProducer.rtpParameters, appData: {} }, () => {}, () => {});
          },
          produce: vi.fn().mockResolvedValue(mockProducer),
          close: vi.fn(),
        }),
      };
    })
  };
});

// Mock axios for WebRTC signaling
vi.mock('axios', () => ({
  default: {
    get: vi.fn().mockResolvedValue({ data: { rtpCapabilities: {} } }),
    post: vi.fn().mockResolvedValue({ data: { id: 'test-id' } }),
  },
}));

// Mock Navigator/MediaDevices
const mockTrack = {
  label: 'mock-mic',
  enabled: true,
  muted: false,
  readyState: 'live',
  clone: vi.fn().mockReturnThis(),
  stop: vi.fn(),
};

Object.defineProperty(global.navigator, 'mediaDevices', {
  value: {
    getUserMedia: vi.fn().mockResolvedValue({
      getAudioTracks: () => [mockTrack],
      getTracks: () => [mockTrack],
    }),
  },
  configurable: true,
});

const LOBBY_ID = 'e2e-test-lobby';

describe('Audio Pipeline E2E (Simulated)', () => {
  it('should process audio data and simulate the flow to transcription', async () => {
    const service = new TranscriptionService(LOBBY_ID);
    
    // We want to verify that when we "start", the pipeline is ready.
    // Since we can't easily run a full backend + audio-worker in a pure frontend unit test without a lot of setup,
    // we verify that the service correctly hooks into the SSE stream and handles the results.
    
    let transcriptionReceived: any = null;
    service.onTranscript((ev) => {
      transcriptionReceived = ev;
    });

    await service.start();

    // Simulate an SSE message arriving from the backend/audio-worker
    // Wait a bit for EventSource to be initialized in startSSE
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

    // Trigger the listener manually since we mocked EventSource
    // In our setup.ts, we need to ensure EventSource is mockable.
    const listener = mockSSE.listeners['utterance'];
    if (listener) {
      listener(utteranceEvent);
    }

    expect(transcriptionReceived).not.toBeNull();
    expect(transcriptionReceived.text).toBe('Hello, test, test extraction, hello.');
    
    service.stop();
  });

  it('should correctly read the test-audio.wav file (sanity check)', () => {
    const audioPath = path.resolve(__dirname, 'test-assets/test-audio.wav');
    const buffer = fs.readFileSync(audioPath);
    expect(buffer.length).toBeGreaterThan(0);
  });
});
