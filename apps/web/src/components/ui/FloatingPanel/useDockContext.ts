import { useContext } from 'react';
import { DockContext, type DockContextValue } from './DockContextValue';

export function useDockContext(): DockContextValue | null {
  return useContext(DockContext);
}
