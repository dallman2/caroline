import React from 'react';
import { useTheme } from '../../hooks/useTheme';
import { type ColorMode } from '../../services/storage.service';

export const ThemeToggle: React.FC = () => {
  const { colorMode, setColorMode } = useTheme();

  const modes: { value: ColorMode; label: string; icon: string }[] = [
    { value: 'dark-whiteboard', label: 'Dark Whiteboard', icon: 'dark_mode' },
    { value: 'light-whiteboard', label: 'Light Whiteboard', icon: 'light_mode' },
    { value: 'dark-blackboard', label: 'Dark Blackboard', icon: 'border_outer' },
    { value: 'light-blackboard', label: 'Light Blackboard', icon: 'border_all' },
  ];

  return (
    <div className="flex items-center gap-2 px-3 h-8 bg-bg-inset border border-border rounded-sm transition-all duration-200 hover:bg-border hover:border-accent">
      <span className="material-icons text-lg text-accent">
        {modes.find(m => m.value === colorMode)?.icon || 'palette'}
      </span>
      <select 
        className="bg-transparent border-none text-text-h font-mono text-xs font-semibold uppercase tracking-wider cursor-pointer outline-none pr-2 max-md:hidden [&_option]:bg-bg [&_option]:text-text [&_option]:uppercase"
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
