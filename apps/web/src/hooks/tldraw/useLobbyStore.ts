import { 
  createTLStore, 
  defaultShapeUtils, 
  isShape,
  type TLRecord,
} from 'tldraw';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AutomergeSyncService } from '../../services/sync.service';
import { validateBridgeState, repairShape, toTLRecord, fromTLRecord, logger } from '@caroline/shared';
import type { ShapeRecord } from '@caroline/shared';

export interface DistillerAction {
  id: string;
  type: string;
  description: string;
  timestamp: number;
  patchId: string;
}

/**
 * Hook to manage a tldraw store with Automerge persistence.
 */
export function useLobbyStore(lobbyId: string, onDistillerAction?: (action: DistillerAction) => void) {
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [automergeRecords, setAutomergeRecords] = useState<Record<string, unknown>>({});
  const onActionRef = useRef(onDistillerAction);
  useLayoutEffect(() => {
    onActionRef.current = onDistillerAction;
  });
  
  const store = useMemo(() => {
    return createTLStore({ shapeUtils: defaultShapeUtils });
  }, []);

  const syncService = useMemo(() => {
    return new AutomergeSyncService(lobbyId);
  }, [lobbyId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setStatus('loading');
    syncService.connect().catch((err) => {
      logger.error('Failed to connect sync service', { lobbyId, error: { message: err instanceof Error ? err.message : String(err) } });
      setStatus('error');
    });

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
      setAutomergeRecords(rawRecords as Record<string, unknown>);
      const recordCount = Object.keys(rawRecords).length;
      if (recordCount > 0) {
        logger.info('Bridge: processing Automerge records', { lobbyId, recordCount });
      }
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
          recordsToPut.push(toTLRecord(processed));
        }
      }

      if (recordsToPut.length > 0) {
        logger.info('Bridge: putting records into tldraw store', { lobbyId, putCount: recordsToPut.length });
        for (const record of recordsToPut) {
          if (!isShape(record)) continue;
          // props access on TLShape union — logging boundary
          const props = record.props as Record<string, unknown>;
          onActionRef.current?.({
            id: record.id,
            type: record.type,
            description: String(props?.text || props?.name || ''),
            timestamp: Date.now(),
            patchId: `sync-${record.id}`,
          });
        }
        try {
          store.mergeRemoteChanges(() => {
            for (const record of recordsToPut) {
              try {
                store.put([record]);
              } catch (recordErr) {
                logger.error('tldraw store rejected individual record', {
                  lobbyId,
                  recordId: record.id,
                  recordType: record.typeName,
                  error: { message: recordErr instanceof Error ? recordErr.message : String(recordErr) },
                });
              }
            }
          });
        } catch (e) {
          logger.error('tldraw store rejected records — batch dropped', {
            lobbyId,
            error: { message: e instanceof Error ? e.message : String(e) },
            rejectedCount: recordsToPut.length,
            firstRecord: recordsToPut[0] ? { id: recordsToPut[0].id, type: recordsToPut[0].typeName } : undefined,
          });
        }
      } else {
        logger.warn('Bridge: no records to put after validation/repair', {
          lobbyId,
          rawCount: recordCount,
          errorCount: validation.errors.length,
          warningCount: validation.warnings.length,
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
          doc.whiteboard.records[record.id] = fromTLRecord(record);
        });
        Object.values(event.changes.updated).forEach(([, to]) => {
          if (to.id === 'document:document' || to.id === 'page:page') return;
          doc.whiteboard.records[to.id] = fromTLRecord(to);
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

  return { store, status, automergeRecords, syncService };
}
