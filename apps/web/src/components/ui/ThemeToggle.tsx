import React from 'react';
import { useTheme } from '../../hooks/useTheme';
import { type ColorMode } from '../../services/storage.service';
import styles from './ThemeToggle.module.css';

export const ThemeToggle: React.FC = () => {
  const { colorMode, setColorMode } = useTheme();

  const modes: { value: ColorMode; label: string; icon: string }[] = [
    { value: 'dark-whiteboard', label: 'Dark Whiteboard', icon: 'dark_mode' },
    { value: 'light-whiteboard', label: 'Light Whiteboard', icon: 'light_mode' },
    { value: 'dark-blackboard', label: 'Dark Blackboard', icon: 'border_outer' },
    { value: 'light-blackboard', label: 'Light Blackboard', icon: 'border_all' },
  ];

  return (
    <div className={styles.container}>
      <span className={`material-icons ${styles.icon}`}>
        {modes.find(m => m.value === colorMode)?.icon || 'palette'}
      </span>
      <select 
        className={styles.select}
        value={colorMode}
        onChange={(e) => setColorMode(e.target.value as ColorMode)}
        title="Select Color Mode"
      >
        {modes.map(mode => (
          <option key={mode.value} value={mode.value}>
            {mode.label}
          </option>
        ))}
      </select>
    </div>
  );
};
