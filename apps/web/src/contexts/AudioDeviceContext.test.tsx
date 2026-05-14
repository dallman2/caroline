import { renderHook, waitFor } from '@testing-library/react';
import { expect, test } from 'vitest';
import { AudioDeviceProvider, useAudioDeviceContext } from './AudioDeviceContext';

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
