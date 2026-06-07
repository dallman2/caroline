export interface PanelPosition {
  x: number;
  y: number;
}

export type DockSide = 'left' | 'right';

export interface DockedPanelInfo {
  id: string;
  side: DockSide;
  collapsed: boolean;
}

export interface PanelLayout {
  top: number;
  height: number;
}

export const DOCK_WIDTH = 320;
export const DOCK_SNAP_THRESHOLD = 100;
export const DOCK_MIN_HEIGHT = 120;
export const HEADER_HEIGHT = 56;
export const HANDLE_HEIGHT = 40;
