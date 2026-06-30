import { describe, it, expect } from 'vitest';
import { parseToolCalls } from '../node';

describe('Distiller App', () => {
  describe('parseToolCalls', () => {
    it('should parse valid tool calls', () => {
      const toolCalls = [
        { id: '1', type: 'function' as const, function: { name: 'create_concept', arguments: '{"intent":"test","_type":"text","x":0,"y":0,"shapeId":"a"}' } },
        { id: '2', type: 'function' as const, function: { name: 'delete_shape', arguments: '{"intent":"remove","shapeId":"b"}' } },
      ];

      const result = parseToolCalls(toolCalls, 'lobby-1');
      expect(result).toHaveLength(2);
      expect(result[0]!.name).toBe('create_concept');
      expect(result[0]!.args).toEqual({ intent: 'test', _type: 'text', x: 0, y: 0, shapeId: 'a' });
      expect(result[1]!.name).toBe('delete_shape');
    });

    it('should skip tool calls with malformed JSON arguments', () => {
      const toolCalls = [
        { id: '1', type: 'function' as const, function: { name: 'create_concept', arguments: '{"valid": true}' } },
        { id: '2', type: 'function' as const, function: { name: 'update_shape', arguments: '{not valid json' } },
        { id: '3', type: 'function' as const, function: { name: 'delete_shape', arguments: '{"shapeId":"c"}' } },
      ];

      const result = parseToolCalls(toolCalls, 'lobby-1');
      expect(result).toHaveLength(2);
      expect(result[0]!.name).toBe('create_concept');
      expect(result[1]!.name).toBe('delete_shape');
    });

    it('should return empty array when all tool calls are malformed', () => {
      const toolCalls = [
        { id: '1', type: 'function' as const, function: { name: 'create_concept', arguments: 'not json' } },
        { id: '2', type: 'function' as const, function: { name: 'update_shape', arguments: '' } },
      ];

      const result = parseToolCalls(toolCalls, 'lobby-1');
      expect(result).toHaveLength(0);
    });

    it('should handle empty tool calls array', () => {
      const result = parseToolCalls([], 'lobby-1');
      expect(result).toHaveLength(0);
    });

    it('should skip non-function type tool calls', () => {
      const toolCalls = [
        { id: '1', type: 'custom' as any, name: 'something' },
        { id: '2', type: 'function' as const, function: { name: 'create_concept', arguments: '{"x":1}' } },
      ];

      const result = parseToolCalls(toolCalls as any, 'lobby-1');
      expect(result).toHaveLength(1);
      expect(result[0]!.name).toBe('create_concept');
    });

    // --- Task 4.2 snapshot/integration tests ---

    it('should parse a realistic create_concept tool call with all fields', () => {
      const toolCalls = [
        {
          id: 'call_abc123',
          type: 'function' as const,
          function: {
            name: 'create_concept',
            arguments: JSON.stringify({
              intent: 'Extract the core concept of cosmic composition from the opening statement',
              _type: 'text',
              shapeId: 'cosmic-composition',
              text: 'The universe is made of atoms and stars',
              color: 'blue',
              w: 200,
              h: 100,
              fill: 'none',
              note: '',
              anchor: 'top-left',
            }),
          },
        },
      ];

      const result = parseToolCalls(toolCalls, 'lobby-test');
      expect(result).toHaveLength(1);
      expect(result[0]!.name).toBe('create_concept');
      expect(result[0]!.args).toMatchObject({
        intent: 'Extract the core concept of cosmic composition from the opening statement',
        _type: 'text',
        shapeId: 'cosmic-composition',
        text: 'The universe is made of atoms and stars',
        color: 'blue',
      });
    });

    it('should parse multiple different tool types in a single LLM response', () => {
      const toolCalls = [
        {
          id: 'call_1',
          type: 'function' as const,
          function: {
            name: 'create_concept',
            arguments: JSON.stringify({
              intent: 'Capture the player-as-universe concept',
              _type: 'text',
              shapeId: 'the-player',
              text: 'The player is the universe experiencing itself',
              color: 'green',
            }),
          },
        },
        {
          id: 'call_2',
          type: 'function' as const,
          function: {
            name: 'create_arrow',
            arguments: JSON.stringify({
              intent: 'Connect player to cosmic composition',
              shapeId: 'arrow-player-cosmos',
              fromId: 'the-player',
              toId: 'cosmic-composition',
              text: 'is the',
              color: 'black',
            }),
          },
        },
        {
          id: 'call_3',
          type: 'function' as const,
          function: {
            name: 'create_frame',
            arguments: JSON.stringify({
              intent: 'Group science concepts',
              shapeId: 'frame-science',
              name: 'Scientific Concepts',
              color: 'violet',
            }),
          },
        },
      ];

      const result = parseToolCalls(toolCalls, 'lobby-test');
      expect(result).toHaveLength(3);
      expect(result[0]!.name).toBe('create_concept');
      expect(result[1]!.name).toBe('create_arrow');
      expect(result[1]!.args).toMatchObject({ fromId: 'the-player', toId: 'cosmic-composition' });
      expect(result[2]!.name).toBe('create_frame');
      expect(result[2]!.args).toMatchObject({ name: 'Scientific Concepts' });
    });

    it('should parse a delete_shape tool call with intent', () => {
      const toolCalls = [
        {
          id: 'call_del',
          type: 'function' as const,
          function: {
            name: 'delete_shape',
            arguments: JSON.stringify({
              intent: 'Remove obsolete concept',
              shapeId: 'old-concept',
            }),
          },
        },
      ];

      const result = parseToolCalls(toolCalls, 'lobby-test');
      expect(result).toHaveLength(1);
      expect(result[0]!.name).toBe('delete_shape');
      expect(result[0]!.args).toEqual({ intent: 'Remove obsolete concept', shapeId: 'old-concept' });
    });

    it('should parse an update_shape tool call', () => {
      const toolCalls = [
        {
          id: 'call_upd',
          type: 'function' as const,
          function: {
            name: 'update_shape',
            arguments: JSON.stringify({
              intent: 'Refine the player concept with love insight',
              update: {
                shapeId: 'the-player',
                text: 'The player is the universe — the player is love',
                color: 'green',
              },
            }),
          },
        },
      ];

      const result = parseToolCalls(toolCalls, 'lobby-test');
      expect(result).toHaveLength(1);
      expect(result[0]!.name).toBe('update_shape');
      expect(result[0]!.args).toMatchObject({
        intent: 'Refine the player concept with love insight',
        update: {
          shapeId: 'the-player',
          text: 'The player is the universe — the player is love',
        },
      });
    });

    it('should skip a tool call with deeply malformed arguments inside a mixed batch', () => {
      const toolCalls = [
        {
          id: 'call_good',
          type: 'function' as const,
          function: {
            name: 'create_concept',
            arguments: JSON.stringify({ intent: 'valid', _type: 'text', shapeId: 'a' }),
          },
        },
        {
          id: 'call_bad',
          type: 'function' as const,
          function: {
            name: 'create_arrow',
            arguments: '{fromId: missing quotes, toId: also bad}',
          },
        },
        {
          id: 'call_also_good',
          type: 'function' as const,
          function: {
            name: 'create_frame',
            arguments: JSON.stringify({ intent: 'group', shapeId: 'f1', name: 'Test' }),
          },
        },
      ];

      const result = parseToolCalls(toolCalls, 'lobby-test');
      // Only the valid JSON calls survive; malformed is skipped
      expect(result).toHaveLength(2);
      expect(result[0]!.name).toBe('create_concept');
      expect(result[1]!.name).toBe('create_frame');
    });
  });
});
