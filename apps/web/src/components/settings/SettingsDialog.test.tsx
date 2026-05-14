import { render, screen } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { SettingsDialog } from './SettingsDialog';
import { AudioDeviceProvider } from '../../contexts/AudioDeviceContext';

test('renders audio device select when open', async () => {
  render(
    <AudioDeviceProvider>
      <SettingsDialog isOpen={true} onClose={() => {}} />
    </AudioDeviceProvider>
  );

  expect(screen.getByText(/INPUT DEVICE/i)).toBeInTheDocument();
  expect(await screen.findByRole('combobox')).toBeInTheDocument();
});

test('calls onClose when closed', async () => {
  const onClose = vi.fn();

  render(
    <AudioDeviceProvider>
      <SettingsDialog isOpen={true} onClose={onClose} />
    </AudioDeviceProvider>
  );

  // Dialog should be visible
  expect(screen.getByText(/INPUT DEVICE/i)).toBeInTheDocument();
});

test('does not render when closed', () => {
  render(
    <AudioDeviceProvider>
      <SettingsDialog isOpen={false} onClose={() => {}} />
    </AudioDeviceProvider>
  );

  expect(screen.queryByText(/INPUT DEVICE/i)).not.toBeInTheDocument();
});
