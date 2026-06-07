import React from 'react';

interface VideoControlsProps {
  isVideoOn: boolean;
  onToggleVideo: () => void;
  cameraDeviceId: string;
  availableCameras: MediaDeviceInfo[];
  onCameraChange: (deviceId: string) => void;
}

export const VideoControls: React.FC<VideoControlsProps> = ({
  isVideoOn,
  onToggleVideo,
  cameraDeviceId,
  availableCameras,
  onCameraChange,
}) => {
  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        className={`flex items-center justify-center w-7 h-7 rounded-sm border border-transparent cursor-pointer transition-all hover:bg-bg-inset hover:border-border ${isVideoOn ? 'text-text' : 'text-aperture-rust'}`}
        onClick={onToggleVideo}
        title={isVideoOn ? 'Turn Video Off' : 'Turn Video On'}
        aria-label={isVideoOn ? 'Turn Video Off' : 'Turn Video On'}
      >
        <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
          <path d="M1 3h9v6H1V3z" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round" />
          {isVideoOn ? (
            <path d="M11 5l2-2v6l-2-2" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
          ) : (
            <path d="M12 2L2 12" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
          )}
        </svg>
      </button>

      {availableCameras.length > 1 && (
        <select
          className="text-[10px] p-0.5 border border-border bg-bg-inset text-text font-mono rounded-sm cursor-pointer max-w-[80px]"
          value={cameraDeviceId}
          onChange={(e) => onCameraChange(e.target.value)}
          aria-label="Camera"
          title="Select camera"
        >
          {availableCameras.map((cam) => (
            <option key={cam.deviceId} value={cam.deviceId}>
              {cam.label ? cam.label.slice(0, 12) : `Cam ${cam.deviceId.slice(0, 4)}`}
            </option>
          ))}
        </select>
      )}
    </div>
  );
};
