import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { DockSide } from './types';
import { DOCK_WIDTH, HANDLE_HEIGHT, HEADER_HEIGHT } from './types';
import { useDrag } from './useDrag';
import { useDockContext } from './useDockContext';
import styles from './FloatingPanel.module.css';

interface FloatingPanelProps {
  title: string;
  defaultDockSide?: DockSide | null;
  children: React.ReactNode;
  collapsedTitle?: string;
  /** Optional data-panel-name attribute for DOM-based test selectors. */
  panelName?: string;
}

const getOrCreatePortalElement = (): HTMLDivElement => {
  let el = document.getElementById('caroline-floating-layer');
  if (!el) {
    el = document.createElement('div');
    el.id = 'caroline-floating-layer';
    document.body.appendChild(el);
  }
  return el as HTMLDivElement;
};

export const FloatingPanel: React.FC<FloatingPanelProps> = ({
  title,
  defaultDockSide = null,
  children,
  collapsedTitle,
  panelName,
}) => {
  const id = useId();
  const dock = useDockContext();
  const { position, isDragging, isDocked, dockSide, panelRef, handleProps, setPosition, setDocked, undock } =
    useDrag();
  const [collapsed, setCollapsed] = useState(false);
  const [zIndex, setZIndex] = useState(210);
  const initializedRef = useRef(false);
  const [portalElement] = useState(getOrCreatePortalElement);

  const currentDockSide: DockSide | null = isDocked ? dockSide : null;

  useEffect(() => {
    if (initializedRef.current) return;
    initializedRef.current = true;

    if (defaultDockSide) {
      setDocked(true, defaultDockSide);
    } else {
      setPosition({ x: 60, y: HEADER_HEIGHT + 16 });
    }
  }, [defaultDockSide, setDocked, setPosition]);

  useEffect(() => {
    if (!dock) return;
    if (currentDockSide && !collapsed) {
      dock.register(id, { side: currentDockSide, collapsed: false });
    } else if (currentDockSide && collapsed) {
      dock.register(id, { side: currentDockSide, collapsed: true });
    }
    return () => dock.unregister(id);
  }, [dock, id, currentDockSide, collapsed]);

  const bringToFront = useCallback(() => {
    setZIndex((prev) => prev + 1);
  }, []);

  const toggleCollapse = useCallback(() => {
    setCollapsed((prev) => !prev);
  }, []);

  const handleUndock = useCallback(() => {
    undock();
    const panel = panelRef.current;
    if (panel) {
      const viewportW = window.innerWidth;
      const rect = panel.getBoundingClientRect();
      const floatingX =
        currentDockSide === 'right'
          ? viewportW - rect.width - 20
          : 20;
      setPosition({ x: floatingX, y: rect.top });
    }
  }, [undock, panelRef, setPosition, currentDockSide]);

  const layout = dock?.getLayout(id) ?? null;

  const buildPanelStyle = (): React.CSSProperties => {
    if (isDocked && layout) {
      return {
        position: 'fixed',
        [currentDockSide === 'left' ? 'left' : 'right']: 0,
        top: `${layout.top}px`,
        width: `${DOCK_WIDTH}px`,
        height: collapsed ? `${HANDLE_HEIGHT}px` : `${layout.height}px`,
        zIndex: 150,
        borderTopLeftRadius: currentDockSide === 'right' ? '6px' : 0,
        borderTopRightRadius: currentDockSide === 'left' ? '6px' : 0,
        borderBottomLeftRadius: 0,
        borderBottomRightRadius: 0,
        borderLeft: currentDockSide === 'left' ? 'none' : undefined,
        borderRight: currentDockSide === 'right' ? 'none' : undefined,
      };
    }
    return {
      position: 'fixed' as const,
      width: `${DOCK_WIDTH}px`,
      zIndex,
      left: `${position.x}px`,
      top: `${position.y}px`,
    };
  };

  const panelStyle = buildPanelStyle();
  const collapsedLabel = collapsedTitle ?? title.slice(0, 3).toUpperCase();

  const panel = (
    <div
      ref={panelRef}
      className={`${styles.panel} ${isDragging ? styles.dragging : ''} ${isDocked ? styles.docked : ''}`}
      style={panelStyle}
      onPointerDown={bringToFront}
      role="region"
      aria-label={title}
      {...(panelName ? { 'data-panel-name': panelName } : {})}
    >
      <div className={styles.handle} {...handleProps}>
        <div className={styles.grip}>
          <span />
          <span />
          <span />
        </div>
        <span className={styles.collapsedLabel}>
          {collapsed ? collapsedLabel : ''}
        </span>
        <span className={styles.title}>{!collapsed ? title : ''}</span>
        <div className={styles.handleActions}>
          {isDocked && !collapsed && (
            <button
              type="button"
              className={styles.handleButton}
              onClick={handleUndock}
              title="Undock"
              aria-label="Undock panel"
            >
              <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
                <path d="M4 1H10V7M10 1L2 10" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
          )}
          <button
            type="button"
            className={styles.handleButton}
            onClick={toggleCollapse}
            title={collapsed ? 'Expand' : 'Collapse'}
            aria-label={collapsed ? 'Expand panel' : 'Collapse panel'}
          >
            <svg
              width="12"
              height="12"
              viewBox="0 0 12 12"
              fill="none"
              style={{
                transform: collapsed ? 'rotate(180deg)' : 'rotate(0deg)',
                transition: 'transform 0.2s',
              }}
            >
              <path d="M2 4L6 8L10 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        </div>
      </div>
      {!collapsed && <div className={styles.content}>{children}</div>}
    </div>
  );

  if (!portalElement) return null;
  return createPortal(panel, portalElement);
};
