import React, { createContext, useContext, useEffect, useState } from 'react';
import { StorageService, type ColorMode } from '../services/storage.service';

interface ThemeContextType {
  colorMode: ColorMode;
  setColorMode: (mode: ColorMode) => void;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [colorMode, setColorModeState] = useState<ColorMode>(() => {
    return StorageService.getItem('caroline_theme') || 'dark-whiteboard';
  });

  const setColorMode = (mode: ColorMode) => {
    setColorModeState(mode);
    StorageService.setItem('caroline_theme', mode);
  };

  useEffect(() => {
    const root = window.document.documentElement;
    
    // Remove existing theme classes
    const themeClasses = [
      'theme-dark-whiteboard', 
      'theme-light-whiteboard', 
      'theme-dark-blackboard', 
      'theme-light-blackboard'
    ];
    root.classList.remove(...themeClasses);
    
    // Add current theme class
    root.classList.add(`theme-${colorMode}`);
  }, [colorMode]);

  return (
    <ThemeContext.Provider value={{ colorMode, setColorMode }}>
      {children}
    </ThemeContext.Provider>
  );
};

// eslint-disable-next-line react-refresh/only-export-components
export const useTheme = () => {
  const context = useContext(ThemeContext);
  if (context === undefined) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return context;
};
