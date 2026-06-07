import { createContext } from 'react';
import type { DockSide, PanelLayout } from './types';

export interface DockContextValue {
  register: (id: string, info: { side: DockSide; collapsed: boolean }) => void;
  unregister: (id: string) => void;
  getLayout: (id: string) => PanelLayout | null;
  dockedPanelCount: (side: DockSide) => number;
}

export const DockContext = createContext<DockContextValue | null>(null);
