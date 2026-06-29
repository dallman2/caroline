import { describe, it, expect } from 'vitest';
import { constructDistillerContext } from '@caroline/shared/node';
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

  it('should reference new partitioned tool names in instructions', () => {
    const doc: WhiteboardDoc = {
      records: {},
      meta: { lobbyId: 'test', createdAt: '', updatedAt: '' }
    };
    const context = constructDistillerContext(doc, []);
    const prompt = context[0]!.content as string;

    expect(prompt).toContain('create_concept');
    expect(prompt).toContain('create_arrow');
    expect(prompt).toContain('create_frame');
  });

  it('should include few-shot examples with create_arrow fromId and toId', () => {
    const doc: WhiteboardDoc = {
      records: {},
      meta: { lobbyId: 'test', createdAt: '', updatedAt: '' }
    };
    const context = constructDistillerContext(doc, [{ userId: 'u1', content: 'hello', timestamp: 'now' }]);
    const prompt = context[0]!.content as string;

    expect(prompt).toContain('## Examples');
    expect(prompt).toContain('fromId');
    expect(prompt).toContain('toId');
    // Should demonstrate arrow creation with concrete shape IDs
    expect(prompt).toContain('"the-player"');
    expect(prompt).toContain('"cosmic-composition"');
  });

  it('should include tool-specific examples for create_frame with name', () => {
    const doc: WhiteboardDoc = {
      records: {},
      meta: { lobbyId: 'test', createdAt: '', updatedAt: '' }
    };
    const context = constructDistillerContext(doc, []);
    const prompt = context[0]!.content as string;

    expect(prompt).toContain('create_frame');
    expect(prompt).toContain('"Scientific Concepts"');
    expect(prompt).toContain('"frame-science"');
  });

  it('should exclude arrows and frames from the 1 shape per turn limit', () => {
    const doc: WhiteboardDoc = {
      records: {},
      meta: { lobbyId: 'test', createdAt: '', updatedAt: '' }
    };
    const context = constructDistillerContext(doc, []);
    const prompt = context[0]!.content as string;

    expect(prompt).toContain('concept');
    expect(prompt).toContain('Arrow and frame shapes do NOT count');
  });

  it('should not contain the old "Stay silent" instruction', () => {
    const doc: WhiteboardDoc = {
      records: {},
      meta: { lobbyId: 'test', createdAt: '', updatedAt: '' }
    };
    const context = constructDistillerContext(doc, []);
    const prompt = context[0]!.content as string;

    expect(prompt).not.toContain('Stay silent if nothing meaningful to add or update');
    // Should have minimum action directive instead — connect/organize/refine when no new concept
    expect(prompt).toContain('connect (create_arrow), organize (create_frame), or refine (update_shape)');
  });

  it('should include explicit connection-building instruction with ID examples', () => {
    const doc: WhiteboardDoc = {
      records: {},
      meta: { lobbyId: 'test', createdAt: '', updatedAt: '' }
    };
    const context = constructDistillerContext(doc, []);
    const prompt = context[0]!.content as string;

    // Sprint 7.9 retuned the connection instruction — assertions match the current phrasing
    expect(prompt).toContain('AFTER EVERY create_concept: immediately check if the new shape relates to any existing shape');
    expect(prompt).toContain('create an arrow in the SAME turn');
    // ID-format example showing [shape-id] brackets map to fromId/toId
    expect(prompt).toContain('[cosmic-composition] means fromId: "cosmic-composition"');
  });

  it('should list required and optional fields for each create tool', () => {
    const doc: WhiteboardDoc = {
      records: {},
      meta: { lobbyId: 'test', createdAt: '', updatedAt: '' }
    };
    const context = constructDistillerContext(doc, []);
    const prompt = context[0]!.content as string;

    expect(prompt).toContain('REQUIRED fields');
    expect(prompt).toContain('OPTIONAL fields');
    expect(prompt).toContain('intent, shapeId, fromId, toId');
  });

  it('should include create_frame tool with required name instruction', () => {
    const doc: WhiteboardDoc = {
      records: {},
      meta: { lobbyId: 'test', createdAt: '', updatedAt: '' }
    };
    const context = constructDistillerContext(doc, []);
    const prompt = context[0]!.content as string;

    expect(prompt).toContain('ORGANIZE (create_frame)');
    expect(prompt).toContain('intent, shapeId, name');
  });
});
