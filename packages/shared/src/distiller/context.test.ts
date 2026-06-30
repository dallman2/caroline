import { describe, it, expect } from 'vitest';
import { constructDistillerContext } from '../node';
import type { WhiteboardDoc } from '../schemas/automerge';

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
    // Sprint 8.1: stronger rejection language in prompt
    expect(prompt).toContain('REJECTED by the system');
    expect(prompt).toContain('create a near-duplicate');
    expect(prompt).toContain('Batch identity check');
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

  // --- Task 4.1 snapshot-based context tests ---

  it('(a) multi-turn conversation with action items — prompt includes shape instructions', () => {
    const doc: WhiteboardDoc = {
      records: {},
      meta: { lobbyId: 'test', createdAt: '', updatedAt: '' }
    };
    const transcripts = [
      { userId: 'alice', content: 'We need to plan the architecture review for next sprint.', timestamp: '2024-01-01T00:00:00Z' },
      { userId: 'bob', content: 'Agreed. Let us list the components: auth, canvas, and audio worker.', timestamp: '2024-01-01T00:00:05Z' },
      { userId: 'alice', content: 'Auth should use JWT with refresh tokens. Canvas needs performance improvements.', timestamp: '2024-01-01T00:00:10Z' },
      { userId: 'bob', content: 'I will take auth, you take canvas. We should also add observability.', timestamp: '2024-01-01T00:00:15Z' },
    ];

    const context = constructDistillerContext(doc, transcripts);
    const systemMsg = context[0]!.content as string;
    const userMsg = context[1]!.content as string;

    // System message has shape creation instructions
    expect(systemMsg).toContain('create_concept');
    expect(systemMsg).toContain('create_arrow');
    expect(systemMsg).toContain('create_frame');

    // User message contains the transcript
    expect(userMsg).toContain('alice: "We need to plan the architecture review for next sprint.');
    expect(userMsg).toContain('bob: "I will take auth, you take canvas.');
  });

  it('(b) single greeting message — still has shape creation instructions', () => {
    const doc: WhiteboardDoc = {
      records: {},
      meta: { lobbyId: 'test', createdAt: '', updatedAt: '' }
    };
    const transcripts = [
      { userId: 'alice', content: 'Hello everyone!', timestamp: 'now' }
    ];

    const context = constructDistillerContext(doc, transcripts);
    const systemMsg = context[0]!.content as string;
    const userMsg = context[1]!.content as string;

    // System message still has the shape instructions
    expect(systemMsg).toContain('create_concept');
    expect(systemMsg).toContain('create_arrow');
    expect(systemMsg).toContain('create_frame');
    expect(systemMsg).toContain('EXTRACT');
    expect(systemMsg).toContain('CONNECT');

    // User message contains the greeting
    expect(userMsg).toContain('alice: "Hello everyone!"');
  });

  it('(c) empty transcript buffer — serialized whiteboard is present', () => {
    const doc: WhiteboardDoc = {
      records: {
        'shape:1': { id: 'shape:1', typeName: 'shape', type: 'text', props: { text: 'Existing Plan' }, parentId: 'page:page' } as any,
        'shape:2': { id: 'shape:2', typeName: 'shape', type: 'arrow', props: { text: 'connects' } } as any,
      },
      meta: { lobbyId: 'test', createdAt: '', updatedAt: '' }
    };

    const context = constructDistillerContext(doc, []);
    const systemMsg = context[0]!.content as string;

    // Whiteboard state is serialized into the system message
    expect(systemMsg).toContain('Current Whiteboard State');
    expect(systemMsg).toContain('Existing Plan');
    // Shape instructions still present even with empty transcript
    expect(systemMsg).toContain('create_concept');
    expect(systemMsg).toContain('DECIDE FIRST');
  });

  it('(d) long conversation with topic shifts — context does not exceed reasonable size', () => {
    const doc: WhiteboardDoc = {
      records: {},
      meta: { lobbyId: 'test', createdAt: '', updatedAt: '' }
    };

    // Simulate a long conversation with 50 utterances across multiple topics
    const transcripts = Array.from({ length: 50 }, (_, i) => ({
      userId: `user-${i % 3}`,
      content: `This is message number ${i} about topic ${Math.floor(i / 10)}. Lorem ipsum dolor sit amet consectetur adipiscing elit.`,
      timestamp: new Date(Date.now() + i * 1000).toISOString(),
    }));

    const context = constructDistillerContext(doc, transcripts);
    const systemMsg = context[0]!.content as string;
    const userMsg = context[1]!.content as string;

    // System message size is bounded (should not bloat with transcript length)
    expect(systemMsg.length).toBeLessThan(10000);

    // User message contains the conversation window
    expect(userMsg).toContain('Recent Conversation:');
    expect(userMsg).toContain('user-0: "This is message number 0');
    expect(userMsg).toContain('user-1: "This is message number 49');

    // Context has exactly 2 messages (system + user)
    expect(context).toHaveLength(2);
    expect(context[0]!.role).toBe('system');
    expect(context[1]!.role).toBe('user');
  });
});
