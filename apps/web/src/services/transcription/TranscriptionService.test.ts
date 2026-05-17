import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MediaService } from '../MediaService';

vi.mock('../ingress.service', () => ({
  IngressService: vi.fn().mockImplementation(() => ({
    getRouterCapabilities: vi.fn().mockResolvedValue({}),
    createTransport: vi.fn().mockResolvedValue({ id: 'transport-id' }),
    connectTransport: vi.fn().mockResolvedValue({}),
    produce: vi.fn().mockResolvedValue({ id: 'producer-id' }),
  })),
}));

vi.mock('axios', () => ({
  default: {
    get: vi.fn().mockResolvedValue({ data: {} }),
    post: vi.fn().mockResolvedValue({ data: { id: 'test-id' } }),
  },
}));

vi.mock('mediasoup-client', () => ({
  Device: vi.fn().mockImplementation(function() {
    return {
      load: vi.fn().mockResolvedValue(undefined),
      createSendTransport: vi.fn().mockReturnValue({
        id: 'transport-id',
        on: vi.fn(),
        produce: vi.fn().mockResolvedValue({ 
          id: 'producer-id',
          pause: vi.fn().mockResolvedValue(undefined),
          resume: vi.fn().mockResolvedValue(undefined),
          close: vi.fn(),
          track: { stop: vi.fn() }
        }),
        close: vi.fn(),
      }),
    };
  }),
}));

global.MediaStream = vi.fn().mockImplementation(function(tracks) {
  return {
    getAudioTracks: vi.fn().mockReturnValue(tracks || []),
    getVideoTracks: vi.fn().mockReturnValue([]),
    getTracks: vi.fn().mockReturnValue(tracks || []),
    clone: vi.fn().mockReturnThis(),
    stop: vi.fn(),
  };
}) as any;

const mockAudioTrack = {
  label: 'mock-mic',
  enabled: true,
  muted: false,
  readyState: 'live',
  kind: 'audio',
  clone: vi.fn().mockImplementation(() => ({
    stop: vi.fn(),
  })),
  stop: vi.fn(),
};

const mockVideoTrack = {
  label: 'mock-cam',
  enabled: true,
  muted: false,
  readyState: 'live',
  kind: 'video',
  clone: vi.fn().mockImplementation(() => ({
    stop: vi.fn(),
  })),
  stop: vi.fn(),
};

const mockAudioStream = {
  getAudioTracks: vi.fn().mockReturnValue([mockAudioTrack]),
  getVideoTracks: vi.fn().mockReturnValue([]),
  getTracks: vi.fn().mockReturnValue([mockAudioTrack]),
};

const mockVideoStream = {
  getAudioTracks: vi.fn().mockReturnValue([]),
  getVideoTracks: vi.fn().mockReturnValue([mockVideoTrack]),
  getTracks: vi.fn().mockReturnValue([mockVideoTrack]),
};

let callCount = 0;
Object.defineProperty(global.navigator, 'mediaDevices', {
  value: {
    getUserMedia: vi.fn().mockImplementation(() => {
      callCount++;
      return Promise.resolve(callCount === 1 ? mockAudioStream : mockVideoStream);
    }),
  },
  writable: true,
});

global.AudioContext = vi.fn().mockImplementation(function() {
  return {
    state: 'suspended',
    resume: vi.fn().mockResolvedValue(undefined),
    createMediaStreamSource: vi.fn().mockReturnValue({
      connect: vi.fn(),
    }),
    createAnalyser: vi.fn().mockReturnValue({
      fftSize: 512,
      connect: vi.fn(),
      getByteTimeDomainData: vi.fn(),
    }),
    createGain: vi.fn().mockReturnValue({
      gain: { value: 1 },
      connect: vi.fn(),
    }),
    destination: {},
    sampleRate: 44100,
    close: vi.fn().mockResolvedValue(undefined),
  };
}) as any;

global.EventSource = vi.fn().mockImplementation(function() {
  return {
    addEventListener: vi.fn(),
    close: vi.fn(),
  };
}) as any;

const LOBBY_ID = 'test-lobby';

describe('MediaService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    callCount = 0;
  });

  it('should initialize and start audio and video production', async () => {
    const service = new MediaService(LOBBY_ID);
    await service.start();

    expect(navigator.mediaDevices.getUserMedia).toHaveBeenCalledTimes(2);
    expect(mockAudioTrack.clone).toHaveBeenCalled();
  });

  it('should toggle mute state', async () => {
    const service = new MediaService(LOBBY_ID);
    await service.start();

    expect(service.isPerUserMuted()).toBe(false);

    service.toggleMute();
    expect(service.isPerUserMuted()).toBe(true);

    service.toggleMute();
    expect(service.isPerUserMuted()).toBe(false);
  });

  it('should not toggle mute when globally muted', async () => {
    const service = new MediaService(LOBBY_ID);
    await service.start();

    service.setGlobalMuteState({
      state: 'muted',
      initiatorId: 'other-user',
      consentedUserIds: [],
      pendingUserIds: [],
    });

    const muted = service.toggleMute();
    expect(muted).toBe(false);
  });

  it('should stop and clean up all resources', async () => {
    const service = new MediaService(LOBBY_ID);
    await service.start();

    service.stop();
    expect(mockAudioTrack.stop).toHaveBeenCalled();
  });
});
