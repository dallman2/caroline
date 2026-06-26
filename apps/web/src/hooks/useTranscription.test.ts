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
