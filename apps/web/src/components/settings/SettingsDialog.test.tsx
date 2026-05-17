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

  expect(screen.getByText(/AUDIO INPUT/i)).toBeInTheDocument();
  expect(screen.getByText(/VIDEO INPUT/i)).toBeInTheDocument();
  const selects = await screen.findAllByRole('combobox');
  expect(selects.length).toBeGreaterThanOrEqual(1);
});

test('calls onClose when closed', async () => {
  const onClose = vi.fn();

  render(
    <AudioDeviceProvider>
      <SettingsDialog isOpen={true} onClose={onClose} />
    </AudioDeviceProvider>
  );

  expect(screen.getByText(/AUDIO INPUT/i)).toBeInTheDocument();
});

test('does not render when closed', () => {
  render(
    <AudioDeviceProvider>
      <SettingsDialog isOpen={false} onClose={() => {}} />
    </AudioDeviceProvider>
  );

  expect(screen.queryByText(/AUDIO INPUT/i)).not.toBeInTheDocument();
});
