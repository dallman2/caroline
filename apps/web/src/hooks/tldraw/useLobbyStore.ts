import { 
  createTLStore, 
  defaultShapeUtils, 
  type TLRecord,
} from 'tldraw';
import { useEffect, useMemo, useState } from 'react';
import { AutomergeSyncService } from '../../services/sync.service';
import { validateBridgeState, repairShape, logger } from '@caroline/shared';
import type { ShapeRecord } from '@caroline/shared';

/**
 * Hook to manage a tldraw store with Automerge persistence.
 */
export function useLobbyStore(lobbyId: string) {
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  
  const store = useMemo(() => {
    return createTLStore({ shapeUtils: defaultShapeUtils });
  }, []);

  const syncService = useMemo(() => {
    return new AutomergeSyncService(lobbyId);
  }, [lobbyId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setStatus('loading');
    syncService.connect();

    // 1. Sync Automerge -> tldraw
    const unsubscribeSync = syncService.subscribe((doc) => {
      if (!doc.whiteboard || !doc.whiteboard.records) {
        syncService.change((d) => {
          if (!d.whiteboard) {
            d.whiteboard = {
              records: {},
              meta: {
                lobbyId,
                createdAt: new Date().toISOString(),
                updatedAt: new Date().toISOString(),
              }
            };
          }
        });
        return;
      }

      // Bulk update tldraw store with records from Automerge
      const rawRecords = doc.whiteboard.records;
      const validation = validateBridgeState(rawRecords);

      if (validation.errors.length > 0 || validation.warnings.length > 0) {
        for (const warn of validation.warnings) {
          logger.warn('Bridge validator warning', { shapeId: warn.shapeId, code: warn.code, lobbyId });
        }
        for (const err of validation.errors) {
          logger.warn('Bridge validator error', { shapeId: err.shapeId, code: err.code, lobbyId });
        }
      }

      const recordsToPut: TLRecord[] = [];
      for (const [, record] of Object.entries(rawRecords)) {
        let processed: ShapeRecord | null = record;
        for (const err of validation.errors) {
          if (processed === null) break;
          const maybeRepaired = repairShape(processed, err);
          if (maybeRepaired !== null) {
            processed = maybeRepaired as ShapeRecord;
          } else if (err.shapeId === processed.id) {
            processed = null;
            break;
          }
        }
        for (const warn of validation.warnings) {
          if (processed === null) break;
          if (warn.shapeId !== processed.id) continue;
          const maybeRepaired = repairShape(processed, warn);
          if (maybeRepaired !== null) {
            processed = maybeRepaired as ShapeRecord;
          }
        }
        if (processed !== null) {
          // Strip Automerge-internal props that tldraw rejects
          const cleaned = structuredClone(processed) as Record<string, unknown>;
          if (cleaned.props && typeof cleaned.props === 'object') {
            const p = cleaned.props as Record<string, unknown>;
            if (cleaned.type === 'text') {
              delete p.labelColor;
            }
            if ('textAlign' in p && !p.textAlign) {
              p.textAlign = 'middle';
            }
          }
          recordsToPut.push(cleaned as unknown as TLRecord);
        }
      }

      if (recordsToPut.length > 0) {
        store.mergeRemoteChanges(() => {
          store.put(recordsToPut);
        });
      }
      
      setStatus('ready');
    });

    // 2. Sync tldraw -> Automerge
    const unsubscribeStore = store.listen((event) => {
      if (event.source !== 'user') return;

      syncService.change((doc) => {
        if (!doc.whiteboard) {
           doc.whiteboard = { records: {}, meta: { lobbyId, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() } };
        }
        
        // Handle additions and updates — skip internal tldraw record types
        Object.values(event.changes.added).forEach((record) => {
          if (record.id === 'document:document' || record.id === 'page:page') return;
          doc.whiteboard.records[record.id] = structuredClone(record) as unknown as ShapeRecord;
        });
        Object.values(event.changes.updated).forEach(([, to]) => {
          if (to.id === 'document:document' || to.id === 'page:page') return;
          doc.whiteboard.records[to.id] = structuredClone(to) as unknown as ShapeRecord;
        });
        // Handle removals
        Object.values(event.changes.removed).forEach((record) => {
          delete doc.whiteboard.records[record.id];
        });
        
        doc.whiteboard.meta.updatedAt = new Date().toISOString();
      });
    }, { scope: 'document' });

    return () => {
      unsubscribeSync();
      unsubscribeStore();
      syncService.disconnect();
    };
  }, [lobbyId, syncService, store]);

  return { store, status };
}
