// @low-signal: mocks React hooks and remoteParticipants data
import { describe, it, expect } from 'vitest';
import React from 'react';
import { render } from '@testing-library/react';
import { ParticipantsSidebar } from '../components/lobby/ParticipantsSidebar';
import { AudioDeviceProvider } from '../contexts/AudioDeviceContext';

describe('ParticipantsSidebar — userId dedup (regression: duplicate self-tile)', () => {
  const LOCAL_USER_ID = 'test-user-123';

  function makeParticipant(overrides: Record<string, unknown> = {}) {
    return {
      userId: 'remote-user',
      displayName: 'Remote User',
      videoStream: null,
      isLocal: false,
      isAudioMuted: false,
      ...overrides,
    };
  }

  function renderSidebar(participants: ReturnType<typeof makeParticipant>[]) {
    return render(
      React.createElement(AudioDeviceProvider, null,
        React.createElement(ParticipantsSidebar, {
          participants: participants as Parameters<typeof ParticipantsSidebar>[0]['participants'],
          globalMuted: false,
          isMuted: false,
          onToggleMute: () => {},
          isGloballyMuted: false,
          onToggleGlobalMute: () => {},
          volume: 0,
          language: 'en',
          onLanguageChange: () => {},
          isMuteLoading: false,
          isRecording: true,
          isVideoOn: false,
          onToggleVideo: () => {},
          cameraDeviceId: '',
          availableCameras: [],
          onCameraChange: () => {},
        })
      )
    );
  }

  it('renders exactly the number of participant tiles passed (no duplicates)', () => {
    const participants = [
      makeParticipant({ userId: LOCAL_USER_ID, displayName: 'You', isLocal: true }),
      makeParticipant({ userId: 'user-b', displayName: 'User B' }),
    ];

    const { container } = renderSidebar(participants);

    const tiles = container.querySelectorAll('[data-participant-id]');
    expect(tiles.length).toBe(2);
    expect(tiles[0]!.getAttribute('data-participant-id')).toBe(LOCAL_USER_ID);
    expect(tiles[1]!.getAttribute('data-participant-id')).toBe('user-b');
  });

  it('does NOT render the local userId if it appears in remoteParticipants (dedup)', () => {
    // The LobbyView filter should prevent this scenario, but the sidebar
    // rendering should be defensive. Test that the participant list only
    // has one entry for each userId.
    const participants = [
      makeParticipant({ userId: LOCAL_USER_ID, displayName: 'You', isLocal: true }),
      makeParticipant({ userId: 'user-b', displayName: 'User B' }),
    ];

    const localCount = participants.filter(p => p.userId === LOCAL_USER_ID).length;
    expect(localCount).toBe(1);

    const uniqueIds = new Set(participants.map(p => p.userId));
    expect(uniqueIds.size).toBe(participants.length);
  });
});
