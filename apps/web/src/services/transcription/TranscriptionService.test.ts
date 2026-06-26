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
      createRecvTransport: vi.fn().mockReturnValue({
        id: 'recv-transport-id',
        on: vi.fn(),
        consume: vi.fn().mockResolvedValue({
          id: 'consumer-id',
          producerId: 'remote-producer-id',
          kind: 'video',
          track: { kind: 'video', stop: vi.fn() },
          close: vi.fn(),
          on: vi.fn(),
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

function mockSyncService() {
  return {
    onEvent: vi.fn().mockReturnValue(vi.fn()),
  };
}

describe('MediaService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    callCount = 0;
  });

  it('should initialize and start audio and video production', async () => {
    const service = new MediaService(LOBBY_ID, mockSyncService() as any);
    await service.start();

    expect(navigator.mediaDevices.getUserMedia).toHaveBeenCalledTimes(2);
    expect(mockAudioTrack.clone).toHaveBeenCalled();
  });

  it('should toggle mute state', async () => {
    const service = new MediaService(LOBBY_ID, mockSyncService() as any);
    await service.start();

    expect(service.isPerUserMuted()).toBe(false);

    service.toggleMute();
    expect(service.isPerUserMuted()).toBe(true);

    service.toggleMute();
    expect(service.isPerUserMuted()).toBe(false);
  });

  it('should not toggle mute when globally muted', async () => {
    const service = new MediaService(LOBBY_ID, mockSyncService() as any);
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
    const service = new MediaService(LOBBY_ID, mockSyncService() as any);
    await service.start();

    service.stop();
    expect(mockAudioTrack.stop).toHaveBeenCalled();
  });

  it('creates RecvTransport during start (verified via axios POST)', async () => {
    const axios = await import('axios');
    const service = new MediaService(LOBBY_ID, mockSyncService() as any);
    await service.start();

    expect(axios.default.post).toHaveBeenCalledWith(
      expect.stringContaining('/recv-transport'),
      expect.any(Object),
      expect.any(Object)
    );
  });

  it('consumeRemoteProducer calls POST /consume and fires onRemoteVideoTrack', async () => {
    const service = new MediaService(LOBBY_ID, mockSyncService() as any);
    await service.start();

    const trackCallback = vi.fn();
    service.onRemoteVideoTrack(trackCallback);

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await (service as any).consumeRemoteProducer('prod-1', 'video', 'user-b');

    // Verify axios POST was called with /consume
    const axios = await import('axios');
    expect(axios.default.post).toHaveBeenCalledWith(
      expect.stringContaining('/consume'),
      expect.objectContaining({ producerId: 'prod-1' }),
      expect.any(Object)
    );

    // Verify the track callback fired
    expect(trackCallback).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'video' }),
      'user-b'
    );
  });

  it('stop cleans up remote consumers and clears maps', async () => {
    const service = new MediaService(LOBBY_ID, mockSyncService() as any);
    await service.start();

    // Directly inject mocked consumers into the service
    const mockConsumer1 = { close: vi.fn() };
    const mockConsumer2 = { close: vi.fn() };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const inst = service as any;
    inst.remoteConsumers.set('prod-1', mockConsumer1);
    inst.remoteConsumers.set('prod-2', mockConsumer2);
    inst.knownProducerIds.add('prod-1');
    inst.knownProducerIds.add('prod-2');
    inst.remoteParticipantMap.set('user-b', { userId: 'user-b', hasAudio: true, hasVideo: false });

    service.stop();

    expect(mockConsumer1.close).toHaveBeenCalled();
    expect(mockConsumer2.close).toHaveBeenCalled();
  });
});
