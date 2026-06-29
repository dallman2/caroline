import { describe, it, expect } from 'vitest';
import { serializeWhiteboard } from '@caroline/shared/node';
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
    expect(output).toContain('- [item1] text: "Goal 1"');
    expect(output).toContain('### Uncategorized Items');
    expect(output).toContain('- [item2] text: "Uncategorized"');
  });
});

describe('Arrow Topology Serialization', () => {
  it('should show arrow with both bindings as A → B', () => {
    const doc: WhiteboardDoc = {
      records: {
        'shape:rect1': { id: 'shape:rect1', typeName: 'shape', type: 'rectangle', x: 0, y: 0, parentId: 'page:page' } as any,
        'shape:text2': { id: 'shape:text2', typeName: 'shape', type: 'text', x: 200, y: 0, props: { text: 'End' }, parentId: 'page:page' } as any,
        'shape:arrow1': {
          id: 'shape:arrow1', typeName: 'shape', type: 'arrow',
          x: 0, y: 0, x1: 0, y1: 0, x2: 100, y2: 0,
          props: { text: 'leads to' },
          parentId: 'page:page',
        } as any,
        'binding:arrow1:start': {
          id: 'binding:arrow1:start', typeName: 'binding', type: 'arrow',
          fromId: 'shape:arrow1', toId: 'shape:rect1',
          props: { terminal: 'start', snap: 'none' },
        } as any,
        'binding:arrow1:end': {
          id: 'binding:arrow1:end', typeName: 'binding', type: 'arrow',
          fromId: 'shape:arrow1', toId: 'shape:text2',
          props: { terminal: 'end', snap: 'none' },
        } as any,
      },
      meta: { lobbyId: 'test', createdAt: '', updatedAt: '' }
    };
    const output = serializeWhiteboard(doc);
    expect(output).toContain('arrow: [rect1] (rectangle)');
    expect(output).toContain('→ [text2] (text)');
    expect(output).toContain('("leads to")');
  });

  it('should show arrow with only from binding as A → ?', () => {
    const doc: WhiteboardDoc = {
      records: {
        'shape:rect1': { id: 'shape:rect1', typeName: 'shape', type: 'rectangle', x: 0, y: 0, parentId: 'page:page' } as any,
        'shape:arrow2': {
          id: 'shape:arrow2', typeName: 'shape', type: 'arrow',
          x: 0, y: 0, props: { text: '' },
          parentId: 'page:page',
        } as any,
        'binding:arrow2:start': {
          id: 'binding:arrow2:start', typeName: 'binding', type: 'arrow',
          fromId: 'shape:arrow2', toId: 'shape:rect1',
          props: { terminal: 'start', snap: 'none' },
        } as any,
      },
      meta: { lobbyId: 'test', createdAt: '', updatedAt: '' }
    };
    const output = serializeWhiteboard(doc);
    expect(output).toContain('[rect1] (rectangle) → ?');
  });

  it('should show arrow with only to binding as ? → B', () => {
    const doc: WhiteboardDoc = {
      records: {
        'shape:text3': { id: 'shape:text3', typeName: 'shape', type: 'text', props: { text: 'Target' }, parentId: 'page:page' } as any,
        'shape:arrow3': {
          id: 'shape:arrow3', typeName: 'shape', type: 'arrow',
          x: 0, y: 0, props: { text: '' },
          parentId: 'page:page',
        } as any,
        'binding:arrow3:end': {
          id: 'binding:arrow3:end', typeName: 'binding', type: 'arrow',
          fromId: 'shape:arrow3', toId: 'shape:text3',
          props: { terminal: 'end', snap: 'none' },
        } as any,
      },
      meta: { lobbyId: 'test', createdAt: '', updatedAt: '' }
    };
    const output = serializeWhiteboard(doc);
    expect(output).toContain('? → [text3] (text)');
  });

  it('should show unconnected arrow with label', () => {
    const doc: WhiteboardDoc = {
      records: {
        'shape:arrow4': {
          id: 'shape:arrow4', typeName: 'shape', type: 'arrow',
          x: 0, y: 0, props: { text: 'unconnected arrow' },
          parentId: 'page:page',
        } as any,
      },
      meta: { lobbyId: 'test', createdAt: '', updatedAt: '' }
    };
    const output = serializeWhiteboard(doc);
    expect(output).toContain('arrow (unconnected)');
    expect(output).toContain('"unconnected arrow"');
  });

  it('should resolve multiple arrows correctly', () => {
    const doc: WhiteboardDoc = {
      records: {
        'shape:A': { id: 'shape:A', typeName: 'shape', type: 'text', props: { text: 'A' }, parentId: 'page:page' } as any,
        'shape:B': { id: 'shape:B', typeName: 'shape', type: 'rectangle', parentId: 'page:page' } as any,
        'shape:C': { id: 'shape:C', typeName: 'shape', type: 'ellipse', parentId: 'page:page' } as any,
        'shape:arrAB': {
          id: 'shape:arrAB', typeName: 'shape', type: 'arrow',
          x: 0, y: 0, props: { text: 'first' },
          parentId: 'page:page',
        } as any,
        'shape:arrBC': {
          id: 'shape:arrBC', typeName: 'shape', type: 'arrow',
          x: 0, y: 0, props: { text: '' },
          parentId: 'page:page',
        } as any,
        'binding:arrAB:start': {
          id: 'binding:arrAB:start', typeName: 'binding', type: 'arrow',
          fromId: 'shape:arrAB', toId: 'shape:A',
          props: { terminal: 'start', snap: 'none' },
        } as any,
        'binding:arrAB:end': {
          id: 'binding:arrAB:end', typeName: 'binding', type: 'arrow',
          fromId: 'shape:arrAB', toId: 'shape:B',
          props: { terminal: 'end', snap: 'none' },
        } as any,
        'binding:arrBC:start': {
          id: 'binding:arrBC:start', typeName: 'binding', type: 'arrow',
          fromId: 'shape:arrBC', toId: 'shape:B',
          props: { terminal: 'start', snap: 'none' },
        } as any,
        'binding:arrBC:end': {
          id: 'binding:arrBC:end', typeName: 'binding', type: 'arrow',
          fromId: 'shape:arrBC', toId: 'shape:C',
          props: { terminal: 'end', snap: 'none' },
        } as any,
      },
      meta: { lobbyId: 'test', createdAt: '', updatedAt: '' }
    };
    const output = serializeWhiteboard(doc);

    // First arrow: A → B with label
    expect(output).toContain('[A] (text) → [B] (rectangle)');
    expect(output).toContain('("first")');

    // Second arrow: B → C without label
    expect(output).toContain('[B] (rectangle) → [C] (ellipse)');
    // Should not include empty label parentheses for second arrow
    expect(output).not.toMatch(/\(\)/);
  });

  it('should include arrow in frame children with connection info', () => {
    const doc: WhiteboardDoc = {
      records: {
        'shape:frame1': { id: 'shape:frame1', typeName: 'shape', type: 'frame', props: { name: 'Section' } } as any,
        'shape:textA': { id: 'shape:textA', typeName: 'shape', type: 'text', props: { text: 'A' }, parentId: 'shape:frame1' } as any,
        'shape:textB': { id: 'shape:textB', typeName: 'shape', type: 'text', props: { text: 'B' }, parentId: 'shape:frame1' } as any,
        'shape:arrowInFrame': {
          id: 'shape:arrowInFrame', typeName: 'shape', type: 'arrow',
          x: 0, y: 0, props: { text: 'connects' },
          parentId: 'shape:frame1',
        } as any,
        'binding:arrowInFrame:start': {
          id: 'binding:arrowInFrame:start', typeName: 'binding', type: 'arrow',
          fromId: 'shape:arrowInFrame', toId: 'shape:textA',
          props: { terminal: 'start', snap: 'none' },
        } as any,
        'binding:arrowInFrame:end': {
          id: 'binding:arrowInFrame:end', typeName: 'binding', type: 'arrow',
          fromId: 'shape:arrowInFrame', toId: 'shape:textB',
          props: { terminal: 'end', snap: 'none' },
        } as any,
      },
      meta: { lobbyId: 'test', createdAt: '', updatedAt: '' }
    };
    const output = serializeWhiteboard(doc);
    expect(output).toContain('### Frame: Section');
    expect(output).toContain('arrow: [textA] (text) → [textB] (text) ("connects")');
  });

  it('should handle null/undefined document', () => {
    // @ts-expect-error testing null edge case
    const output = serializeWhiteboard(null);
    expect(output).toContain('empty');
  });
});
