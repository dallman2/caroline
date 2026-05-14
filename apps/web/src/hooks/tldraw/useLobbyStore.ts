import { 
  createTLStore, 
  defaultShapeUtils, 
  type TLRecord,
} from 'tldraw';
import { useEffect, useMemo, useState } from 'react';
import { AutomergeSyncService } from '../../services/sync.service';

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
      const recordsToPut = structuredClone(Object.values(doc.whiteboard.records)) as TLRecord[];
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
        
        // Handle additions and updates
        Object.values(event.changes.added).forEach((record) => {
          doc.whiteboard.records[record.id] = structuredClone(record) as TLRecord;
        });
        Object.values(event.changes.updated).forEach(([, to]) => {
          doc.whiteboard.records[to.id] = structuredClone(to) as TLRecord;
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
