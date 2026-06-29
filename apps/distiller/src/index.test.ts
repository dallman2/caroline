import { describe, it, expect } from 'vitest';
import { parseToolCalls } from '@caroline/shared/node';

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
  });
});
