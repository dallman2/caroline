import { describe, it, expect, vi, beforeEach } from 'vitest';
import { TranscriptionService } from './TranscriptionService';

// Mock IngressService
vi.mock('../ingress.service', () => ({
  IngressService: vi.fn().mockImplementation(function() {
    return {
      sendTelemetry: vi.fn()
    };
  })
}));

describe('TranscriptionService', () => {
  const LOBBY_ID = 'test-lobby';

  beforeEach(() => {
    vi.clearAllMocks();
    // Mock navigator.gpu and other browser APIs
    (global as any).navigator = {
      ...global.navigator,
      gpu: {},
      mediaDevices: {
        getUserMedia: vi.fn()
      }
    };
  });

  it('should initialize and prefer Whisper (Tier 1) if WebGPU is available', async () => {
    const service = new TranscriptionService(LOBBY_ID);
    // @ts-ignore
    const startWhisperSpy = vi.spyOn(service, 'startWhisper').mockResolvedValue(undefined);
    
    await service.start();
    
    expect(startWhisperSpy).toHaveBeenCalled();
  });

  it('should fallback to Web Speech (Tier 2) if WebGPU is missing', async () => {
    delete (navigator as any).gpu;
    const service = new TranscriptionService(LOBBY_ID);
    // @ts-ignore
    const startWebSpeechSpy = vi.spyOn(service, 'startWebSpeech').mockImplementation(() => {});
    
    await service.start();
    
    expect(startWebSpeechSpy).toHaveBeenCalled();
  });
});
