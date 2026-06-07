import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { VideoControls } from './VideoControls';

describe('VideoControls', () => {
  it('renders video toggle and calls onToggleVideo', () => {
    const fn = vi.fn();
    render(
      <VideoControls
        isVideoOn={true}
        onToggleVideo={fn}
        cameraDeviceId="cam-1"
        availableCameras={[]}
        onCameraChange={() => {}}
      />,
    );
    fireEvent.click(screen.getByLabelText('Turn Video Off'));
    expect(fn).toHaveBeenCalledOnce();
  });

  it('shows off state when isVideoOn is false', () => {
    render(
      <VideoControls
        isVideoOn={false}
        onToggleVideo={() => {}}
        cameraDeviceId=""
        availableCameras={[]}
        onCameraChange={() => {}}
      />,
    );
    expect(screen.getByLabelText('Turn Video On')).toBeInTheDocument();
  });

  it('renders camera selector when multiple cameras available', () => {
    const cameras = [
      { deviceId: 'cam-1', kind: 'videoinput' as const, label: 'Camera 1', groupId: 'g1', toJSON: () => ({}) },
      { deviceId: 'cam-2', kind: 'videoinput' as const, label: 'Camera 2', groupId: 'g2', toJSON: () => ({}) },
    ];
    render(
      <VideoControls
        isVideoOn={true}
        onToggleVideo={() => {}}
        cameraDeviceId="cam-1"
        availableCameras={cameras}
        onCameraChange={() => {}}
      />,
    );
    expect(screen.getByLabelText('Camera')).toBeInTheDocument();
  });

  it('hides camera selector when only one camera', () => {
    render(
      <VideoControls
        isVideoOn={true}
        onToggleVideo={() => {}}
        cameraDeviceId="cam-1"
        availableCameras={[]}
        onCameraChange={() => {}}
      />,
    );
    expect(screen.queryByLabelText('Camera')).toBeNull();
  });
});
