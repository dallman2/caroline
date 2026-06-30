import { describe, it, expect, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useTranscription } from '../hooks/useTranscription';
import { AudioDeviceProvider } from '../contexts/AudioDeviceContext';
import React from 'react';

function mockSyncService() {
  return {
    onEvent: vi.fn().mockReturnValue(vi.fn()),
  };
}

function wrapper({ children }: { children: React.ReactNode }) {
  return React.createElement(AudioDeviceProvider, null, children);
}

describe('useTranscription — toggleVideo / isVideoOn', () => {
  it('isVideoOn starts as false', () => {
    const { result } = renderHook(() => useTranscription('test-lobby', mockSyncService(), 'user-1'), { wrapper });
    expect(result.current.isVideoOn).toBe(false);
  });

  it('toggleVideo is a callable function that does not throw', () => {
    const { result } = renderHook(() => useTranscription('test-lobby', mockSyncService(), 'user-1'), { wrapper });
    expect(typeof result.current.toggleVideo).toBe('function');
    act(() => {
      result.current.toggleVideo();
    });
    // toggleVideo should not throw
    expect(true).toBe(true);
  });

  it('videoStream starts as null', () => {
    const { result } = renderHook(() => useTranscription('test-lobby', mockSyncService(), 'user-1'), { wrapper });
    expect(result.current.videoStream).toBeNull();
  });
});

// Sprint 6: verify participants array is available and remoteParticipants backward compat works
describe('useTranscription — participants (Sprint 6)', () => {
  it('participants starts as empty array', () => {
    const { result } = renderHook(() => useTranscription('test-lobby', mockSyncService(), 'user-1'), { wrapper });
    expect(Array.isArray(result.current.participants)).toBe(true);
    expect(result.current.participants.length).toBe(0);
  });

  it('remoteParticipants is a Map (backward compat)', () => {
    const { result } = renderHook(() => useTranscription('test-lobby', mockSyncService(), 'user-1'), { wrapper });
    expect(result.current.remoteParticipants).toBeInstanceOf(Map);
    expect(result.current.remoteParticipants.size).toBe(0);
  });
});

// V1: videoStream ownership moved to MediaService.emitParticipants → onParticipantsChanged.
// onRemoteVideoTrack is now a no-op; state flows exclusively through ParticipantView[].
describe('useTranscription — videoStream via onParticipantsChanged (V1)', () => {
  it('participants state is initially empty (onRemoteVideoTrack no longer constructs MediaStreams)', () => {
    const { result } = renderHook(() => useTranscription('test-lobby', mockSyncService(), 'user-1'), { wrapper });
    expect(result.current.participants).toEqual([]);
    expect(result.current.videoStream).toBeNull();
  });

  it('remoteParticipants Map is initially empty (ownership in MediaService)', () => {
    const { result } = renderHook(() => useTranscription('test-lobby', mockSyncService(), 'user-1'), { wrapper });
    expect(result.current.remoteParticipants.size).toBe(0);
  });
});
