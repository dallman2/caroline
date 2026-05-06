import { describe, it, expect } from 'vitest';
import { constructDistillerContext } from './context';
import { WhiteboardDoc } from '@caroline/shared';

describe('Distiller Context Construction', () => {
  it('should build a context with system and user messages', () => {
    const doc: WhiteboardDoc = {
      records: {},
      meta: { lobbyId: 'test', createdAt: '', updatedAt: '' }
    };
    const transcripts = [
      { userId: 'u1', content: 'hello', timestamp: 'now' }
    ];

    const context = constructDistillerContext(doc, transcripts);
    
    expect(context.length).toBe(2);
    expect(context[0]!.role).toBe('system');
    expect(context[0]!.content).toContain('whiteboard');
    expect(context[1]!.role).toBe('user');
    expect(context[1]!.content).toContain('u1: "hello"');
  });

  it('should include the serialized whiteboard state in the system message', () => {
    const doc: WhiteboardDoc = {
      records: {
        'shape:1': { id: 'shape:1', typeName: 'shape', type: 'text', props: { text: 'Current Plan' }, parentId: 'page:page' } as any,
      },
      meta: { lobbyId: 'test', createdAt: '', updatedAt: '' }
    };
    const context = constructDistillerContext(doc, []);
    
    expect(context[0]!.content).toContain('Current Whiteboard State');
    expect(context[0]!.content).toContain('Current Plan');
  });
});
