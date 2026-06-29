import { describe, it, expect } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useTranscription } from '../hooks/useTranscription';
import { AudioDeviceProvider } from '../contexts/AudioDeviceContext';
import type { TranscriptionEvent } from '../services/MediaService';
import React from 'react';

interface MockSync {
  onEvent(event: string, handler: (data: unknown) => void): () => void;
  _fireEvent(eventName: string, data: unknown): void;
}

function mockSyncService(): MockSync {
  const handlers = new Map<string, Set<(data: unknown) => void>>();
  return {
    onEvent: (eventName: string, handler: (data: unknown) => void): (() => void) => {
      if (!handlers.has(eventName)) handlers.set(eventName, new Set());
      handlers.get(eventName)!.add(handler);
      return () => { handlers.get(eventName)?.delete(handler); };
    },
    _fireEvent(eventName: string, data: unknown) {
      handlers.get(eventName)?.forEach(h => h(data));
    },
  };
}

function wrapper({ children }: { children: React.ReactNode }) {
  return React.createElement(AudioDeviceProvider, null, children);
}

function fireTranscript(service: MockSync, ev: TranscriptionEvent) {
  service._fireEvent('utterance', ev);
}

function makeUtterance(overrides: Partial<TranscriptionEvent> = {}): TranscriptionEvent {
  return {
    text: 'Hello world',
    isFinal: true,
    confidence: 1,
    participantId: 'user-a',
    speaker: 'user-a',
    timestamp: String(Date.now()),
    tier: 'cloud-provider',
    mode: 'per-mic',
    ...overrides,
  };
}

describe('useTranscription — transcript chunking (regression: one giant blob)', () => {
  it('does NOT merge consecutive final utterances from the same speaker', async () => {
    const service = mockSyncService();

    const { result } = renderHook(
      () => useTranscription('test-lobby', service, 'user-5'),
      { wrapper }
    );

    // Flush effects so onTranscript callback is registered
    await act(async () => { });

    expect(result.current.transcripts).toHaveLength(0);

    act(() => {
      fireTranscript(service, makeUtterance({ text: 'First sentence.', timestamp: String(Date.now() + 1) }));
    });
    expect(result.current.transcripts).toHaveLength(1);

    act(() => {
      fireTranscript(service, makeUtterance({ text: 'Second sentence.', timestamp: String(Date.now() + 2) }));
    });
    expect(result.current.transcripts).toHaveLength(2);

    act(() => {
      fireTranscript(service, makeUtterance({ text: 'Third sentence.', timestamp: String(Date.now() + 3) }));
    });
    expect(result.current.transcripts).toHaveLength(3);

    expect(result.current.transcripts[0]!.text).toBe('First sentence.');
    expect(result.current.transcripts[1]!.text).toBe('Second sentence.');
    expect(result.current.transcripts[2]!.text).toBe('Third sentence.');
  });

  it('does NOT merge final utterances across different speakers', async () => {
    const service = mockSyncService();

    const { result } = renderHook(
      () => useTranscription('test-lobby', service, 'user-6'),
      { wrapper }
    );

    await act(async () => { });

    act(() => {
      fireTranscript(service, makeUtterance({ text: 'From user A', speaker: 'user-a', participantId: 'user-a', timestamp: String(Date.now() + 1) }));
    });
    act(() => {
      fireTranscript(service, makeUtterance({ text: 'From user B', speaker: 'user-b', participantId: 'user-b', timestamp: String(Date.now() + 2) }));
    });
    act(() => {
      fireTranscript(service, makeUtterance({ text: 'From user A again', speaker: 'user-a', participantId: 'user-a', timestamp: String(Date.now() + 3) }));
    });

    expect(result.current.transcripts).toHaveLength(3);
    expect(result.current.transcripts[0]!.speaker).toBe('user-a');
    expect(result.current.transcripts[1]!.speaker).toBe('user-b');
    expect(result.current.transcripts[2]!.speaker).toBe('user-a');
  });
});
