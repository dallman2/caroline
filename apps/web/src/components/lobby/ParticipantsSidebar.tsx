import React, { useEffect, useRef } from 'react';
import { StatusDot } from '../ui/StatusDot';
import { MediaControls } from './MediaControls';
import { VideoControls } from './VideoControls';

export interface Participant {
  userId: string;
  displayName: string;
  videoStream: MediaStream | null;
  isLocal: boolean;
  isAudioMuted: boolean;
}

interface ParticipantsSidebarProps {
  participants: Participant[];
  globalMuted: boolean;
  isMuted: boolean;
  onToggleMute: () => void;
  isGloballyMuted: boolean;
  onToggleGlobalMute: () => void;
  volume: number;
  language: string;
  onLanguageChange: (lang: string) => void;
  isMuteLoading: boolean;
  isRecording: boolean;
  isVideoOn: boolean;
  onToggleVideo: () => void;
  cameraDeviceId: string;
  availableCameras: MediaDeviceInfo[];
  onCameraChange: (deviceId: string) => void;
}

function ParticipantTile({ p, globalMuted }: { p: Participant; globalMuted: boolean }) {
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const el = videoRef.current;
    if (el && p.videoStream) {
      el.srcObject = p.videoStream;
    }
    return () => {
      if (el) {
        el.srcObject = null;
      }
    };
  }, [p.videoStream]);

  const hasVideo = p.videoStream !== null;

  return (
    <div className={`flex flex-col items-stretch gap-2 p-3 bg-bg border border-border rounded-sm ${p.isLocal ? 'ring-1 ring-accent/20' : ''}`} data-participant-id={p.userId}>
      <div className="flex items-center gap-2">
        <span className="text-xs font-semibold text-text-h">{p.displayName}</span>
        {p.isLocal && <span className="text-[9px] font-mono text-text uppercase tracking-wider">You</span>}
        {!p.isLocal && hasVideo && (
          <span className="ml-auto text-[9px] font-mono text-accent">video on</span>
        )}
        {p.isAudioMuted && (
          <span className="ml-auto text-[9px] font-mono text-aperture-rust" title="Audio muted">muted</span>
        )}
      </div>
      {hasVideo ? (
        <div className="relative w-full aspect-[4/3] bg-bg border border-border rounded-sm overflow-hidden flex items-center justify-center">
          <video
            ref={videoRef}
            className="w-full h-full object-cover"
            autoPlay
            muted={p.isLocal}
            playsInline
          />
          {globalMuted && (
            <div className="absolute inset-0 bg-aperture-rust/70 flex items-center justify-center text-[10px] font-mono text-white tracking-wider">
              Paused
            </div>
          )}
        </div>
      ) : (
        <div className="flex items-center gap-2">
          <StatusDot status="active" />
          <span className="text-[11px] text-text">Audio only</span>
        </div>
      )}
    </div>
  );
}

export const ParticipantsSidebar: React.FC<ParticipantsSidebarProps> = ({
  participants,
  globalMuted,
  isMuted,
  onToggleMute,
  isGloballyMuted,
  onToggleGlobalMute,
  volume,
  language,
  onLanguageChange,
  isMuteLoading,
  isRecording,
  isVideoOn,
  onToggleVideo,
  cameraDeviceId,
  availableCameras,
  onCameraChange,
}) => {
  return (
    <aside className="w-full h-full flex flex-col bg-bg-inset">
      <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-3">
        {participants.length === 0 && (
          <div className="text-text opacity-50 text-center mt-10 text-[11px] font-mono tracking-wider">
            No participants
          </div>
        )}
        {participants.map((p) => (
          <ParticipantTile key={p.userId} p={p} globalMuted={globalMuted} />
        ))}
      </div>
      <div className="flex items-center justify-between px-3 py-1.5 border-t border-border bg-bg">
        <VideoControls
          isVideoOn={isVideoOn}
          onToggleVideo={onToggleVideo}
          cameraDeviceId={cameraDeviceId}
          availableCameras={availableCameras}
          onCameraChange={onCameraChange}
        />
      </div>
      <MediaControls
        isMuted={isMuted}
        onToggleMute={onToggleMute}
        isGloballyMuted={isGloballyMuted}
        onToggleGlobalMute={onToggleGlobalMute}
        volume={volume}
        language={language}
        onLanguageChange={onLanguageChange}
        isLoading={isMuteLoading}
        disabled={isRecording}
      />
    </aside>
  );
};
