import { renderHook, waitFor } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import { AudioDeviceProvider, useAudioDeviceContext } from './AudioDeviceContext';

beforeEach(() => {
  vi.restoreAllMocks();
});

test('provides devices and selectedDeviceId', async () => {
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <AudioDeviceProvider>{children}</AudioDeviceProvider>
  );

  const { result } = renderHook(() => useAudioDeviceContext(), { wrapper });

  await waitFor(() => {
    expect(result.current.isEnumerating).toBe(false);
  });

  expect(result.current.devices.length).toBeGreaterThanOrEqual(1);
  expect(result.current.selectedDeviceId).toBeTruthy();
  expect(typeof result.current.selectedDeviceId).toBe('string');
});

test('setSelectedDeviceId updates the selected device', async () => {
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <AudioDeviceProvider>{children}</AudioDeviceProvider>
  );

  const { result } = renderHook(() => useAudioDeviceContext(), { wrapper });

  await waitFor(() => {
    expect(result.current.isEnumerating).toBe(false);
  });

  const firstDevice = result.current.devices[0];
  if (firstDevice) {
    result.current.setSelectedDeviceId(firstDevice.deviceId);
    expect(result.current.selectedDeviceId).toBe(firstDevice.deviceId);
  }
});

test('throws when used outside provider', () => {
  expect(() => {
    renderHook(() => useAudioDeviceContext());
  }).toThrow('useAudioDeviceContext must be used within AudioDeviceProvider');
});

test('UI-picker GUID match: exact-match path selects correct device', async () => {
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <AudioDeviceProvider>{children}</AudioDeviceProvider>
  );

  // Store a GUID that exists in the mock
  localStorage.setItem('caroline:selectedDeviceId', 'external-mic');

  const { result } = renderHook(() => useAudioDeviceContext(), { wrapper });

  await waitFor(() => {
    expect(result.current.isEnumerating).toBe(false);
  });

  expect(result.current.selectedDeviceId).toBe('external-mic');
});

test('harness label match: "BlackHole 16ch" resolves to bh16guid', async () => {
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <AudioDeviceProvider>{children}</AudioDeviceProvider>
  );

  // Store a LABEL (harness path) — not a GUID
  localStorage.setItem('caroline:selectedDeviceId', 'BlackHole 16ch');

  const { result } = renderHook(() => useAudioDeviceContext(), { wrapper });

  await waitFor(() => {
    expect(result.current.isEnumerating).toBe(false);
  });

  expect(result.current.selectedDeviceId).toBe('bh16guid');
});

test('harness label with no matching device falls back to first input', async () => {
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <AudioDeviceProvider>{children}</AudioDeviceProvider>
  );

  // Store a label that doesn't match any device
  localStorage.setItem('caroline:selectedDeviceId', 'Foo Mic');

  const { result } = renderHook(() => useAudioDeviceContext(), { wrapper });

  await waitFor(() => {
    expect(result.current.isEnumerating).toBe(false);
  });

  // Falls back to first audio input ('default-mic')
  expect(result.current.selectedDeviceId).toBe('default-mic');
});
