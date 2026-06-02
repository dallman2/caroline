import React from 'react';
import { Dialog } from '../ui/Dialog';
import { useAudioDeviceContext } from '../../contexts/AudioDeviceContext';
import styles from './SettingsDialog.module.css';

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
    <Dialog isOpen={isOpen} onClose={onClose} title="DEVICE SETTINGS">
      <form
        data-toolname="configure_devices"
        data-tooldescription="Select audio and video input devices for the facility"
        onSubmit={(e) => e.preventDefault()}
      >
        <div className={styles.settings}>
          <div className={styles.field}>
            <label className={styles.label} htmlFor="audio-device-select">
              AUDIO INPUT
            </label>
            {isEnumerating ? (
              <div className={styles.enumerating}>SCANNING_DEVICES...</div>
            ) : (
              <select
                id="audio-device-select"
                name="audio_device"
                className={styles.select}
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

          <div className={styles.field}>
            <label className={styles.label} htmlFor="video-device-select">
              VIDEO INPUT
            </label>
            {isEnumerating ? (
              <div className={styles.enumerating}>SCANNING_DEVICES...</div>
            ) : (
              <select
                id="video-device-select"
                name="video_device"
                className={styles.select}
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
              <div className={styles.noDevices}>NO_VIDEO_DEVICES_DETECTED</div>
            )}
          </div>

          {!isEnumerating && devices.length === 0 && (
            <div className={styles.noDevices}>NO_AUDIO_DEVICES_DETECTED</div>
          )}
        </div>
      </form>
    </Dialog>
  );
};
