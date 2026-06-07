import React, { useCallback, useRef, useSyncExternalStore } from 'react';
import type { DockSide, DockedPanelInfo, PanelLayout } from './types';
import { HEADER_HEIGHT, HANDLE_HEIGHT } from './types';
import { DockContext, type DockContextValue } from './DockContextValue';

type RegisterInfo = Omit<DockedPanelInfo, 'id'>;

function computeLayouts(
  panels: Map<string, DockedPanelInfo>,
  viewportHeight: number,
  headerHeight: number,
): Map<string, PanelLayout> {
  const layouts = new Map<string, PanelLayout>();
  const availableHeight = viewportHeight - headerHeight;

  for (const side of ['left', 'right'] as DockSide[]) {
    const sidePanels = Array.from(panels.entries())
      .filter(([, info]) => info.side === side);
    const collapsedPanels = sidePanels.filter(([, info]) => info.collapsed);
    const expandedPanels = sidePanels.filter(([, info]) => !info.collapsed);
    const collapsedCount = collapsedPanels.length;
    const expandedCount = expandedPanels.length;

    const totalCollapsedHeight = collapsedCount * HANDLE_HEIGHT;
    const remainingForExpanded = availableHeight - totalCollapsedHeight;
    const expandedPanelHeight = expandedCount > 0
      ? remainingForExpanded / expandedCount
      : availableHeight - totalCollapsedHeight;

    let topOffset = headerHeight;

    const ordered = [...expandedPanels, ...collapsedPanels];
    for (const [id, info] of ordered) {
      const height = info.collapsed ? HANDLE_HEIGHT : expandedPanelHeight;
      layouts.set(id, { top: topOffset, height });
      topOffset += height;
    }
  }

  return layouts;
}

export const DockContextProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const panelsRef = useRef<Map<string, DockedPanelInfo>>(new Map());
  const listenersRef = useRef<Set<() => void>>(new Set());

  const subscribe = useCallback((listener: () => void) => {
    listenersRef.current.add(listener);
    return () => listenersRef.current.delete(listener);
  }, []);

  const notify = useCallback(() => {
    listenersRef.current.forEach((fn) => fn());
  }, []);

  const getSnapshot = useCallback(() => {
    return panelsRef.current;
  }, []);

  const panels = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);

  const register = useCallback((id: string, info: RegisterInfo) => {
    panelsRef.current.set(id, { ...info, id });
    notify();
  }, [notify]);

  const unregister = useCallback((id: string) => {
    panelsRef.current.delete(id);
    notify();
  }, [notify]);

  const layoutCacheRef = useRef<Map<string, PanelLayout>>(new Map());
  const lastViewportRef = useRef({ w: 0, h: 0 });

  const getLayout = useCallback((id: string): PanelLayout | null => {
    const viewportHeight = window.innerHeight;

    if (lastViewportRef.current.h !== viewportHeight || lastViewportRef.current.w !== window.innerWidth) {
      lastViewportRef.current = { w: window.innerWidth, h: viewportHeight };
      layoutCacheRef.current = computeLayouts(panels, viewportHeight, HEADER_HEIGHT);
      return layoutCacheRef.current.get(id) ?? null;
    }

    const cached = layoutCacheRef.current;
    const existing = cached.get(id);

    if (existing) {
      const docked = panels.get(id);
      if (docked && !docked.collapsed) {
        const expandedPanels = Array.from(panels.values())
          .filter((info) => info.side === docked.side && !info.collapsed);
        if (expandedPanels.length > 0) {
          const collapsedCount = Array.from(panels.values())
            .filter((info) => info.side === docked.side && info.collapsed).length;
          const expandedHeight = (viewportHeight - HEADER_HEIGHT - (collapsedCount * HANDLE_HEIGHT)) / expandedPanels.length;
          return { top: existing.top, height: expandedHeight };
        }
      }

      return existing;
    }

    layoutCacheRef.current = computeLayouts(panels, viewportHeight, HEADER_HEIGHT);
    return layoutCacheRef.current.get(id) ?? null;
  }, [panels]);

  const dockedPanelCount = useCallback(
    (side: DockSide) =>
      Array.from(panels.values()).filter((info) => info.side === side).length,
    [panels],
  );

  const value: DockContextValue = { register, unregister, getLayout, dockedPanelCount };

  return React.createElement(DockContext.Provider, { value }, children);
};
