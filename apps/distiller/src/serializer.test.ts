import { describe, it, expect } from 'vitest';
import { serializeWhiteboard } from './serializer';
import { WhiteboardDoc } from '@caroline/shared';

describe('Distiller Serializer', () => {
  it('should handle empty documents gracefully', () => {
    const doc: WhiteboardDoc = {
      records: {},
      meta: { lobbyId: 'test', createdAt: '', updatedAt: '' }
    };
    const output = serializeWhiteboard(doc);
    expect(output).toContain('empty');
  });

  it('should serialize text shapes into a list', () => {
    const doc: WhiteboardDoc = {
      records: {
        'shape:1': { id: 'shape:1', typeName: 'shape', type: 'text', props: { text: 'Hello World' }, parentId: 'page:page' } as any,
        'shape:2': { id: 'shape:2', typeName: 'shape', type: 'text', props: { text: 'Action Item' }, parentId: 'page:page' } as any,
      },
      meta: { lobbyId: 'test', createdAt: '', updatedAt: '' }
    };
    const output = serializeWhiteboard(doc);
    expect(output).toContain('Hello World');
    expect(output).toContain('Action Item');
  });

  it('should group shapes by frame', () => {
    const doc: WhiteboardDoc = {
      records: {
        'shape:frame1': { id: 'shape:frame1', typeName: 'shape', type: 'frame', props: { name: 'Meeting Goals' } } as any,
        'shape:item1': { id: 'shape:item1', typeName: 'shape', type: 'text', props: { text: 'Goal 1' }, parentId: 'shape:frame1' } as any,
        'shape:item2': { id: 'shape:item2', typeName: 'shape', type: 'text', props: { text: 'Uncategorized' }, parentId: 'page:page' } as any,
      },
      meta: { lobbyId: 'test', createdAt: '', updatedAt: '' }
    };
    const output = serializeWhiteboard(doc);
    expect(output).toContain('### Frame: Meeting Goals');
    expect(output).toContain('- [shape:item1] text: "Goal 1"');
    expect(output).toContain('### Uncategorized Items');
    expect(output).toContain('- [shape:item2] text: "Uncategorized"');
  });
});
