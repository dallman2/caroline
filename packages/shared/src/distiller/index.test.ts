import { describe, it, expect } from 'vitest';
import { validateToolCall, applyToolCall } from './index';
import { WhiteboardDoc } from '../schemas/automerge';

describe('Shared Distiller Logic (TLDraw Agent Kit)', () => {
  describe('validateToolCall', () => {
    it('should validate a full text shape and return coerced data', () => {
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
      const result = validateToolCall('create_shape', args);
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.name).toBe('create_shape');
        const data = result.data as any;
        expect(data.shape._type).toBe('text');
      }
    });

    it('should validate minimal text shape with defaults filled', () => {
      const args = {
        intent: 'test',
        shape: { _type: 'text', x: 0, y: 0, shapeId: 'def' }
      };
      const result = validateToolCall('create_shape', args);
      expect(result.success).toBe(true);
      if (result.success) {
        const shape = (result.data as any).shape;
        expect(shape.text).toBe('');
        expect(shape.anchor).toBe('top-left');
        expect(shape.color).toBe('black');
        expect(shape.note).toBe('');
        expect(shape.maxWidth).toBe(null);
      }
    });

    it('should validate a rectangle shape with defaults for w, h, fill', () => {
      const args = {
        intent: 'test',
        shape: { _type: 'rectangle', x: 10, y: 20, shapeId: 'abc' }
      };
      const result = validateToolCall('create_shape', args);
      expect(result.success).toBe(true);
      if (result.success) {
        const shape = (result.data as any).shape;
        expect(shape.w).toBe(200);
        expect(shape.h).toBe(100);
        expect(shape.fill).toBe('none');
        expect(shape.color).toBe('black');
        expect(shape.note).toBe('');
      }
    });

    it('should validate an arrow shape with default coordinates', () => {
      const args = {
        intent: 'test',
        shape: { _type: 'arrow', shapeId: 'ghi' }
      };
      const result = validateToolCall('create_shape', args);
      expect(result.success).toBe(true);
      if (result.success) {
        const shape = (result.data as any).shape;
        expect(shape.x1).toBe(0);
        expect(shape.y1).toBe(0);
        expect(shape.x2).toBe(100);
        expect(shape.y2).toBe(100);
        expect(shape.fromId).toBe(null);
        expect(shape.toId).toBe(null);
      }
    });

    it('should validate a line shape with default coordinates', () => {
      const args = {
        intent: 'test',
        shape: { _type: 'line', shapeId: 'line-1' }
      };
      const result = validateToolCall('create_shape', args);
      expect(result.success).toBe(true);
      if (result.success) {
        const shape = (result.data as any).shape;
        expect(shape.x1).toBe(0);
        expect(shape.y1).toBe(0);
        expect(shape.x2).toBe(100);
        expect(shape.y2).toBe(0);
      }
    });

    it('should reject create_shape with missing required fields', () => {
      const result = validateToolCall('create_shape', { intent: 'test' });
      expect(result.success).toBe(false);
    });

    it('should reject create_shape with missing _type', () => {
      const result = validateToolCall('create_shape', {
        intent: 'test',
        shape: { x: 0, y: 0, shapeId: 'notype' }
      });
      expect(result.success).toBe(false);
    });

    it('should validate valid delete_shape calls', () => {
      const result = validateToolCall('delete_shape', { intent: 'test', shapeId: '123' });
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.name).toBe('delete_shape');
        expect((result.data as any).shapeId).toBe('123');
      }
    });

    it('should validate valid update_shape calls', () => {
      const result = validateToolCall('update_shape', {
        intent: 'move it',
        update: { shapeId: 'abc', x: 50, y: 100 }
      });
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.name).toBe('update_shape');
        const data = result.data as any;
        expect(data.update.shapeId).toBe('abc');
        expect(data.update.x).toBe(50);
      }
    });

    it('should reject unknown tool names', () => {
      const result = validateToolCall('unknown_tool', { intent: 'x' });
      expect(result.success).toBe(false);
    });
  });

  describe('applyToolCall', () => {
    function makeDoc(): WhiteboardDoc {
      return { records: {}, meta: { lobbyId: 'test', createdAt: '', updatedAt: '' } };
    }

    it('should create a text shape with correct tldraw structure', () => {
      const doc = makeDoc();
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

      const shape = doc.records['shape:node-1'] as any;
      expect(shape).toBeDefined();
      expect(shape.type).toBe('text');
      expect(shape.props.text).toBe('Test Node');
      expect(shape.props.font).toBe('draw');
      expect(shape.meta.note).toBe('Summary of the discussion');
      expect(shape.rotation).toBe(0);
    });

    it('should create a note shape', () => {
      const doc = makeDoc();
      applyToolCall(doc, 'create_shape', {
        intent: 'Add note',
        shape: { _type: 'note', text: 'Note text', x: 0, y: 0, color: 'blue', note: '', shapeId: 'note-1' }
      });

      const shape = doc.records['shape:note-1'] as any;
      expect(shape.type).toBe('note');
      expect(shape.props.text).toBe('Note text');
      expect(shape.props.color).toBe('blue');
      expect(shape.props.align).toBe('middle');
      expect(shape.props.labelColor).toBe('black');
      expect(shape.props.richText).toBeDefined();
      expect(shape.props.richText.type).toBe('doc');
      expect(shape.props.richText.content[0].content[0].text).toBe('Note text');
      expect(shape.props.fontSizeAdjustment).toBe(0);
      expect(shape.props.url).toBe('');
    });

    it('should create a geo shape (rectangle) with correct tldraw type mapping', () => {
      const doc = makeDoc();
      applyToolCall(doc, 'create_shape', {
        intent: 'Add box',
        shape: { _type: 'rectangle', x: 10, y: 20, w: 300, h: 150, color: 'red', fill: 'none', note: '', shapeId: 'rect-1' }
      });

      const shape = doc.records['shape:rect-1'] as any;
      expect(shape.type).toBe('geo');
      expect(shape.props.geo).toBe('rectangle');
      expect(shape.props.w).toBe(300);
      expect(shape.props.h).toBe(150);
      expect(shape.props.color).toBe('red');
      expect(shape.props.labelColor).toBe('black');
      expect(shape.props.richText.type).toBe('doc');
      expect(shape.props.fontSizeAdjustment).toBe(0);
      expect(shape.props.url).toBe('');
    });

    it('should create an ellipse as geo shape', () => {
      const doc = makeDoc();
      applyToolCall(doc, 'create_shape', {
        intent: 'Add circle',
        shape: { _type: 'ellipse', x: 0, y: 0, w: 100, h: 100, color: 'green', fill: 'solid', note: '', shapeId: 'ell-1' }
      });

      const shape = doc.records['shape:ell-1'] as any;
      expect(shape.type).toBe('geo');
      expect(shape.props.geo).toBe('ellipse');
      expect(shape.props.fill).toBe('solid');
    });

    it('should create an arrow shape with start/end points', () => {
      const doc = makeDoc();
      applyToolCall(doc, 'create_shape', {
        intent: 'Connect ideas',
        shape: { _type: 'arrow', x1: 0, y1: 0, x2: 200, y2: 100, color: 'black', note: '', shapeId: 'arr-1', fromId: null, toId: null }
      });

      const shape = doc.records['shape:arr-1'] as any;
      expect(shape.type).toBe('arrow');
      expect(shape.props.start).toEqual({ x: 0, y: 0 });
      expect(shape.props.end).toEqual({ x: 200, y: 100 });
      expect(shape.props.arrowheadEnd).toBe('arrow');
      expect(shape.props.labelColor).toBe('black');
      expect(shape.props.richText).toBeDefined();
      expect(shape.props.fontSizeAdjustment).toBe(0);
    });

    it('should create a line shape with points', () => {
      const doc = makeDoc();
      applyToolCall(doc, 'create_shape', {
        intent: 'Draw separator',
        shape: { _type: 'line', x1: 0, y1: 50, x2: 300, y2: 50, color: 'grey', note: '', shapeId: 'line-1' }
      });

      const shape = doc.records['shape:line-1'] as any;
      expect(shape.type).toBe('line');
      expect(shape.props.points.a1).toEqual({ id: 'a1', index: 'a1', x: 0, y: 0 });
      expect(shape.props.points.a2).toEqual({ id: 'a2', index: 'a2', x: 300, y: 0 });
    });

    it('should update an existing shape', () => {
      const doc = makeDoc();
      doc.records['shape:existing'] = {
        id: 'shape:existing',
        type: 'text',
        x: 0, y: 0,
        props: { text: 'old', color: 'black' }
      };

      applyToolCall(doc, 'update_shape', {
        intent: 'Refine',
        update: { shapeId: 'existing', text: 'new text', x: 50, color: 'red' }
      });

      const shape = doc.records['shape:existing'] as any;
      expect(shape.props.text).toBe('new text');
      expect(shape.x).toBe(50);
      expect(shape.props.color).toBe('red');
    });

    it('should silently skip update for non-existent shape', () => {
      const doc = makeDoc();
      applyToolCall(doc, 'update_shape', {
        intent: 'test',
        update: { shapeId: 'nonexistent', text: 'x' }
      });
      expect(Object.keys(doc.records)).toHaveLength(0);
    });

    it('should delete a shape', () => {
      const doc = makeDoc();
      doc.records['shape:to-delete'] = { id: 'shape:to-delete', type: 'text' };

      applyToolCall(doc, 'delete_shape', { intent: 'cleanup', shapeId: 'to-delete' });
      expect(doc.records['shape:to-delete']).toBeUndefined();
    });

    it('should handle null doc gracefully', () => {
      expect(() => applyToolCall(null as any, 'create_shape', {})).not.toThrow();
    });
  });
});
