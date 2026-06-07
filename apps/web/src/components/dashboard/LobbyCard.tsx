import React from 'react';
import { Button } from '../ui/Button';
import type { LobbySummary } from '@caroline/shared';

interface LobbyCardProps {
  lobby: LobbySummary;
  onJoin: (id: string) => void;
  onDeleteRequest: (id: string) => void;
}

export const LobbyCard: React.FC<LobbyCardProps> = ({ lobby, onJoin, onDeleteRequest }) => {
  return (
    <div className="flex flex-col gap-4 p-5 bg-bg border border-border rounded-sm cursor-pointer transition-all duration-200 shadow-sm hover:border-accent hover:-translate-y-0.5" onClick={() => onJoin(lobby.id)}>
      <div className="flex justify-between items-start">
        <h2 className="text-lg font-medium m-0 text-text-h">{lobby.name || 'Untitled Board'}</h2>
        <span className="text-[10px] px-1.5 py-0.5 bg-bg-inset border border-border rounded-xs font-mono text-accent">Active</span>
      </div>
      
      <div className="flex flex-col gap-1">
        <div className="flex gap-2 font-mono text-[11px]">
          <span className="opacity-50">ID:</span>
          <span className="text-text">{lobby.id.split('-')[0] ?? ''}</span>
        </div>
        <div className="flex gap-2 font-mono text-[11px]">
          <span className="opacity-50">Created:</span>
          <span className="text-text">{new Date(lobby.createdAt).toLocaleDateString()}</span>
        </div>
      </div>

      <div className="flex gap-2 mt-auto">
        <Button className="flex-1" variant="outline">
          JOIN SESSION
        </Button>
        <Button
          className="flex-shrink-0"
          variant="danger"
          onClick={(e) => { e.stopPropagation(); onDeleteRequest(lobby.id); }}
        >
          DELETE
        </Button>
      </div>
    </div>
  );
};
