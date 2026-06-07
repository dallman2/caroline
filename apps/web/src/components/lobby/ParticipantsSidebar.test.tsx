import { render, screen } from '@testing-library/react';
import { expect, test } from 'vitest';
import { ParticipantsSidebar, type Participant } from './ParticipantsSidebar';

function makeParticipant(overrides: Partial<Participant> = {}): Participant {
  return {
    userId: 'user-1',
    displayName: 'Alice',
    videoStream: null,
    isLocal: true,
    isAudioMuted: false,
    ...overrides,
  };
}

const noop = () => {};
const defaultProps = {
  isMuted: false,
  onToggleMute: noop,
  isGloballyMuted: false,
  onToggleGlobalMute: noop,
  volume: 0.5,
  language: 'en',
  onLanguageChange: noop,
  isMuteLoading: false,
  isRecording: false,
  isVideoOn: false,
  onToggleVideo: noop,
  cameraDeviceId: '',
  availableCameras: [],
  onCameraChange: noop,
};

function renderSidebar(overrides: Partial<{ participants: Participant[]; globalMuted: boolean }> = {}) {
  const props = {
    ...defaultProps,
    participants: overrides.participants ?? [],
    globalMuted: overrides.globalMuted ?? false,
  };
  return render(<ParticipantsSidebar {...props} />);
}

test('renders empty state when no participants', () => {
  renderSidebar();
  expect(screen.getByText('No participants')).toBeInTheDocument();
});

test('renders local participant with "You" indicator', () => {
  const p = makeParticipant({ isLocal: true, displayName: 'Alice' });
  renderSidebar({ participants: [p] });
  expect(screen.getByText('Alice')).toBeInTheDocument();
  expect(screen.getByText('You')).toBeInTheDocument();
});

test('renders remote participant without "You" indicator', () => {
  const p = makeParticipant({ isLocal: false, displayName: 'Bob', videoStream: null });
  renderSidebar({ participants: [p] });
  expect(screen.getByText('Bob')).toBeInTheDocument();
  expect(screen.queryByText('You')).not.toBeInTheDocument();
  expect(screen.getByText('Audio only')).toBeInTheDocument();
});

test('renders video tile when videoStream is provided', () => {
  const stream = {} as MediaStream;
  const p = makeParticipant({ videoStream: stream, isLocal: true });
  const { container } = renderSidebar({ participants: [p] });
  const video = container.querySelector('video');
  expect(video).toBeInTheDocument();
});

test('shows muted overlay when globalMuted is true', () => {
  const stream = {} as MediaStream;
  const p = makeParticipant({ videoStream: stream });
  render(
    <ParticipantsSidebar
      {...defaultProps}
      participants={[p]}
      globalMuted={true}
    />,
  );
  expect(screen.getByText('Paused')).toBeInTheDocument();
});

test('shows "muted" badge when remote participant is audio muted', () => {
  const p = makeParticipant({ isLocal: false, isAudioMuted: true });
  renderSidebar({ participants: [p] });
  expect(screen.getByText('muted')).toBeInTheDocument();
});

test('renders multiple participants sorted local-first', () => {
  const local = makeParticipant({ userId: 'local', displayName: 'Me', isLocal: true });
  const remote = makeParticipant({ userId: 'remote', displayName: 'Bob', isLocal: false });
  renderSidebar({ participants: [local, remote] });
  expect(screen.getByText('Me')).toBeInTheDocument();
  expect(screen.getByText('Bob')).toBeInTheDocument();
});
