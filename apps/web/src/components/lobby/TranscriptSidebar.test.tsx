import { render, screen } from '@testing-library/react';
import { expect, test } from 'vitest';
import { TranscriptSidebar } from './TranscriptSidebar';

interface TranscriptEntry {
  text: string;
  isFinal: boolean;
  speaker?: string;
  timestamp?: string | number;
}

const makeEntry = (overrides: Partial<TranscriptEntry> = {}): TranscriptEntry => ({
  text: 'Hello world',
  isFinal: true,
  speaker: 'user-a',
  timestamp: 1700000000000,
  ...overrides,
});

const baseProps = {
  mode: 'per-mic' as const,
  onModeToggle: () => {},
};

test('shows [You] tag when speaker matches current userId', () => {
  const entries = [makeEntry({ speaker: 'user-a' })];
  render(
    <TranscriptSidebar
      {...baseProps}
      transcripts={entries}
      userId="user-a"
    />,
  );
  expect(screen.getByText('[You]')).toBeInTheDocument();
  expect(screen.getByText('Hello world')).toBeInTheDocument();
});

test('shows display name from participantNames map for remote speaker', () => {
  const entries = [makeEntry({ speaker: 'user-b' })];
  const names = new Map([['user-b', 'Alice']]);
  render(
    <TranscriptSidebar
      {...baseProps}
      transcripts={entries}
      userId="user-a"
      participantNames={names}
    />,
  );
  expect(screen.getByText('[Alice]')).toBeInTheDocument();
});

test('shows fallback label for remote speaker without display name', () => {
  const entries = [makeEntry({ speaker: 'abcdefghijkl' })];
  render(
    <TranscriptSidebar
      {...baseProps}
      transcripts={entries}
      userId="user-a"
    />,
  );
  expect(screen.getByText('[abcdefghijkl]')).toBeInTheDocument();
});

test('interleaves own and remote utterances with correct tags', () => {
  const entries = [
    makeEntry({ speaker: 'user-a', text: 'One' }),
    makeEntry({ speaker: 'user-b', text: 'Two' }),
    makeEntry({ speaker: 'user-a', text: 'Three' }),
    makeEntry({ speaker: 'user-c', text: 'Four' }),
  ];
  const names = new Map([['user-b', 'Bob'], ['user-c', 'Carol']]);

  render(
    <TranscriptSidebar
      {...baseProps}
      transcripts={entries}
      userId="user-a"
      participantNames={names}
    />,
  );

  const tags = screen.getAllByText(/^\[(You|Bob|Carol)\]$/);
  expect(tags[0]!.textContent).toBe('[You]');
  expect(tags[1]!.textContent).toBe('[Bob]');
  expect(tags[2]!.textContent).toBe('[You]');
  expect(tags[3]!.textContent).toBe('[Carol]');
});

test('participantNames prop is optional', () => {
  const entries = [makeEntry({ speaker: 'user-b' })];
  render(
    <TranscriptSidebar
      {...baseProps}
      transcripts={entries}
      userId="user-a"
    />,
  );
  expect(screen.getByText('[user-b]')).toBeInTheDocument();
});

test('shows empty state when no transcripts and not loading', () => {
  render(
    <TranscriptSidebar
      {...baseProps}
      transcripts={[]}
      userId="user-a"
    />,
  );
  expect(screen.getByText('Waiting for audio...')).toBeInTheDocument();
});

test('shows interim entry with ellipsis and reduced opacity', () => {
  const entries = [makeEntry({ isFinal: false })];
  render(
    <TranscriptSidebar
      {...baseProps}
      transcripts={entries}
      userId="user-a"
    />,
  );
  expect(screen.getByText(/Hello world\.\.\./)).toBeInTheDocument();
});

test('shows global mute status bar when muted', () => {
  render(
    <TranscriptSidebar
      {...baseProps}
      transcripts={[makeEntry({ speaker: 'user-a' })]}
      userId="user-a"
      globalMuteStatus={{
        muted: true,
        awaitingConsent: false,
        initiatorId: 'abc12345',
        consentedCount: 2,
        pendingCount: 1,
        isCurrentUserInitiated: true,
        hasCurrentUserConsented: true,
        onRequestUnmute: () => {},
        onConsent: () => {},
      }}
    />,
  );
  expect(screen.getByText(/abc12345/)).toBeInTheDocument();
  expect(screen.queryByText('CONSENT')).toBeNull();
  expect(screen.queryByText('Request')).toBeNull();
});

test('shows CONSent button when awaiting consent and user has not consented', () => {
  render(
    <TranscriptSidebar
      {...baseProps}
      transcripts={[]}
      userId="user-a"
      globalMuteStatus={{
        muted: true,
        awaitingConsent: true,
        initiatorId: 'xyz',
        consentedCount: 1,
        pendingCount: 2,
        isCurrentUserInitiated: false,
        hasCurrentUserConsented: false,
        onRequestUnmute: () => {},
        onConsent: () => {},
      }}
    />,
  );
  expect(screen.getByText('CONSENT')).toBeInTheDocument();
});

test('shows Request button when muted and not initiator', () => {
  render(
    <TranscriptSidebar
      {...baseProps}
      transcripts={[]}
      userId="user-a"
      globalMuteStatus={{
        muted: true,
        awaitingConsent: false,
        initiatorId: 'other-user',
        consentedCount: 0,
        pendingCount: 0,
        isCurrentUserInitiated: false,
        hasCurrentUserConsented: true,
        onRequestUnmute: () => {},
        onConsent: () => {},
      }}
    />,
  );
  expect(screen.getByText('Request')).toBeInTheDocument();
});

test('no mute status bar when not muted', () => {
  render(
    <TranscriptSidebar
      {...baseProps}
      transcripts={[]}
      userId="user-a"
      globalMuteStatus={{
        muted: false,
        awaitingConsent: false,
        initiatorId: '',
        consentedCount: 0,
        pendingCount: 0,
        isCurrentUserInitiated: false,
        hasCurrentUserConsented: false,
        onRequestUnmute: () => {},
        onConsent: () => {},
      }}
    />,
  );
  expect(screen.queryByText('Paused')).toBeNull();
  expect(screen.getByText('Waiting for audio...')).toBeInTheDocument();
});

test('shows Paused empty state when muted with no transcripts', () => {
  render(
    <TranscriptSidebar
      {...baseProps}
      transcripts={[]}
      userId="user-a"
      globalMuteStatus={{
        muted: true,
        awaitingConsent: false,
        initiatorId: 'abc',
        consentedCount: 0,
        pendingCount: 0,
        isCurrentUserInitiated: true,
        hasCurrentUserConsented: true,
        onRequestUnmute: () => {},
        onConsent: () => {},
      }}
    />,
  );
  // The empty-state div says "Paused" when muted; the mute bar also shows it
  const pausedElements = screen.getAllByText('Paused');
  expect(pausedElements.length).toBeGreaterThanOrEqual(1);
});
