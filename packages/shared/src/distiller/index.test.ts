import { describe, it, expect } from 'vitest';
import { validateToolCall, applyToolCall } from './index';
import { WhiteboardDoc } from '../schemas/automerge';
import { CreateAction } from '../tldraw-agent';

describe('Shared Distiller Logic (TLDraw Agent Kit)', () => {
  describe('validateToolCall', () => {
    it('should validate valid create_shape calls', () => {
      const args = { 
        intent: 'test', 
        shape: { 
          _type: 'text', 
          text: 'Hello', 
          x: 0, 
          y: 0, 
          anchor: 'center', 
          note: 'test',
          color: 'black',
          shapeId: 'test-id',
          maxWidth: null
        } 
      };
      const res = CreateAction.safeParse({ _type: 'create', ...args });
      if (!res.success) {
        console.log('Validation Error:', JSON.stringify(res.error.format(), null, 2));
      }
      expect(res.success).toBe(true);
    });

    it('should reject create_shape with missing fields', () => {
      expect(validateToolCall('create_shape', { intent: 'test' })).toBe(false);
    });

    it('should validate valid delete_shape calls', () => {
      expect(validateToolCall('delete_shape', { intent: 'test', shapeId: '123' })).toBe(true);
    });
  });

  describe('applyToolCall', () => {
    it('should create a valid text shape for create_shape', () => {
      const doc: WhiteboardDoc = {
        records: {},
        meta: { lobbyId: 'test', createdAt: '', updatedAt: '' }
      };

      applyToolCall(doc, 'create_shape', { 
        intent: 'Add a summary',
        shape: {
          _type: 'text',
          text: 'Test Node',
          x: 150,
          y: 250,
          anchor: 'top-left',
          color: 'black',
          note: 'Summary of the discussion',
          shapeId: 'node-1',
          maxWidth: null
        }
      });

      const records = Object.values(doc.records);
      expect(records.length).toBe(1);
      
      const shape = records[0] as any;
      expect(shape.type).toBe('text');
      expect(shape.props.text).toBeUndefined(); // Obsolete in TLDraw v3
      
      // Critical tldraw validation fields
      expect(shape.rotation).toBe(0);
      expect(shape.meta.note).toBe('Summary of the discussion');
      expect(shape.props.richText).toBeDefined();
      expect(shape.props.richText.type).toBe('doc');
      expect(shape.props.richText.content[0].content[0].text).toBe('Test Node');
    });

    it('should handle missing optional properties gracefully', () => {
      const doc: WhiteboardDoc = {
        records: {},
        meta: { lobbyId: 'test', createdAt: '', updatedAt: '' }
      };

      // @ts-ignore - testing runtime robustness
      applyToolCall(doc, 'create_shape', { 
        intent: 'test',
        shape: { _type: 'text', text: '' } 
      });

      const records = Object.values(doc.records);
      expect(records.length).toBe(1);
      const shape = records[0] as any;
      expect(shape.props.text).toBeUndefined();
      expect(shape.props.richText).toBeDefined();
    });
  });
});
