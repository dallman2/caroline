import React from 'react';
import { Dialog } from '../ui/Dialog';
import { useAudioDeviceContext } from '../../contexts/AudioDeviceContext';

interface SettingsDialogProps {
  isOpen: boolean;
  onClose: () => void;
}

export const SettingsDialog: React.FC<SettingsDialogProps> = ({ isOpen, onClose }) => {
  const {
    devices,
    selectedDeviceId,
    setSelectedDeviceId,
    videoDevices,
    selectedVideoDeviceId,
    setSelectedVideoDeviceId,
    isEnumerating
  } = useAudioDeviceContext();

  return (
    <Dialog isOpen={isOpen} onClose={onClose} title="Device Settings">
      <form
        data-toolname="configure_devices"
        data-tooldescription="Select audio and video input devices for the facility"
        onSubmit={(e) => e.preventDefault()}
      >
        <div className="flex flex-col gap-5">
          <div className="flex flex-col gap-2">
            <label className="font-mono text-[11px] text-accent uppercase tracking-wider" htmlFor="audio-device-select">
              AUDIO INPUT
            </label>
            {isEnumerating ? (
              <div className="font-mono text-[11px] text-text opacity-60 py-2">Scanning...</div>
            ) : (
              <select
                id="audio-device-select"
                name="audio_device"
                className="w-full text-xs p-2 border border-border bg-bg-inset text-text font-mono rounded-sm cursor-pointer focus:border-accent-brand focus:outline-none"
                data-toolparamdescription="Audio input device ID"
                value={selectedDeviceId}
                onChange={(e) => setSelectedDeviceId(e.target.value)}
              >
                {devices.map(d => (
                  <option key={d.deviceId} value={d.deviceId}>
                    {d.label || `Mic ${d.deviceId.slice(0, 4)}`}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="flex flex-col gap-2">
            <label className="font-mono text-[11px] text-accent uppercase tracking-wider" htmlFor="video-device-select">
              VIDEO INPUT
            </label>
            {isEnumerating ? (
              <div className="font-mono text-[11px] text-text opacity-60 py-2">Scanning...</div>
            ) : (
              <select
                id="video-device-select"
                name="video_device"
                className="w-full text-xs p-2 border border-border bg-bg-inset text-text font-mono rounded-sm cursor-pointer focus:border-accent-brand focus:outline-none"
                data-toolparamdescription="Video input device ID"
                value={selectedVideoDeviceId}
                onChange={(e) => setSelectedVideoDeviceId(e.target.value)}
              >
                {videoDevices.map(d => (
                  <option key={d.deviceId} value={d.deviceId}>
                    {d.label || `Camera ${d.deviceId.slice(0, 4)}`}
                  </option>
                ))}
              </select>
            )}
            {!isEnumerating && videoDevices.length === 0 && (
              <div className="font-mono text-[11px] text-aperture-rust py-2">No video devices found</div>
            )}
          </div>

          {!isEnumerating && devices.length === 0 && (
            <div className="font-mono text-[11px] text-aperture-rust py-2">No audio devices found</div>
          )}
        </div>
      </form>
    </Dialog>
  );
};
