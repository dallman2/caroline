// @low-signal: mocks WebRTC boundary (MediaStreamTrack, MediaStream, navigator.mediaDevices)
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { MediaService } from './MediaService';

function mockSyncService() {
  return {
    onEvent: vi.fn().mockReturnValue(vi.fn()),
  };
}

function createMockProducer() {
  return {
    close: vi.fn(),
    track: { stop: vi.fn() },
  };
}

function createMockTrack(): MediaStreamTrack {
  const track = { stop: vi.fn() } as unknown as MediaStreamTrack;
  return track;
}

function createMockStream(tracks?: MediaStreamTrack[]): MediaStream {
  return {
    getTracks: () => tracks ?? [],
  } as unknown as MediaStream;
}

describe('MediaService video methods', () => {
  let service: MediaService;

  beforeEach(() => {
    service = new MediaService('test-lobby', mockSyncService());
  });

  describe('isVideoActive', () => {
    it('returns false by default', () => {
      expect(service.isVideoActive).toBe(false);
    });
  });

  describe('stopVideo', () => {
    it('does nothing when no video is active', () => {
      expect(() => service.stopVideo()).not.toThrow();
      expect(service.isVideoActive).toBe(false);
    });

    it('closes producer, stops track, stops stream, fires callback', () => {
      const producerMock = createMockProducer() as unknown as {
        close: ReturnType<typeof vi.fn>;
        track: { stop: ReturnType<typeof vi.fn> };
      };
      const trackMock = createMockTrack();
      const streamMock = createMockStream([trackMock]);

      (service as unknown as Record<string, unknown>).videoProducer = producerMock;
      (service as unknown as Record<string, unknown>).videoTrack = trackMock;
      (service as unknown as Record<string, unknown>).videoStream = streamMock;

      const callback = vi.fn();
      service.onVideoStream(callback);

      service.stopVideo();

      expect(producerMock.close).toHaveBeenCalled();
      expect(trackMock.stop).toHaveBeenCalled();
      expect(callback).toHaveBeenCalledWith(null);
      expect(service.isVideoActive).toBe(false);
    });

    it('is idempotent — calling twice does not throw', () => {
      expect(() => {
        service.stopVideo();
        service.stopVideo();
      }).not.toThrow();
    });
  });

  describe('startVideo', () => {
    it('calls captureVideo which invokes getUserMedia', async () => {
      const mockStream = createMockStream([createMockTrack()]);
      const originalGetUserMedia = navigator.mediaDevices.getUserMedia;
      navigator.mediaDevices.getUserMedia = vi.fn().mockResolvedValue(mockStream);

      const callback = vi.fn();
      service.onVideoStream(callback);

      await service.startVideo();

      expect(navigator.mediaDevices.getUserMedia).toHaveBeenCalledWith(
        expect.objectContaining({ video: expect.any(Object) }),
      );

      navigator.mediaDevices.getUserMedia = originalGetUserMedia;
    });

    it('survives getUserMedia rejection gracefully', async () => {
      const consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const originalGetUserMedia = navigator.mediaDevices.getUserMedia;
      navigator.mediaDevices.getUserMedia = vi.fn().mockRejectedValue(new Error('NotAllowedError'));

      await expect(service.startVideo()).resolves.toBeUndefined();
      expect(consoleWarn).toHaveBeenCalled();
      const warnArg = consoleWarn.mock.calls[0]?.[0];
      expect(warnArg).toContain('Video capture failed');
      expect(warnArg).toContain('NotAllowedError');

      navigator.mediaDevices.getUserMedia = originalGetUserMedia;
      consoleWarn.mockRestore();
    });
  });
});
