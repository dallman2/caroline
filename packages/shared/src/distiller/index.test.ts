import { describe, it, expect } from 'vitest';
import { validateToolCall, applyToolCall } from './index';
import type { ToolCallArgs } from './index';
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

    it('should coerce cased tool name and _type and include warnings', () => {
      const result = validateToolCall('CreateShape', {
        intent: 'test',
        shape: { _type: 'Text', x: 0, y: 0, shapeId: 'a' },
      });
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.name).toBe('create_shape');
        expect(result.warnings).toBeDefined();
        expect(result.warnings!.map(w => w.path)).toContain('toolName');
        expect(result.warnings!.map(w => w.path)).toContain('shape._type');
      }
    });

    it('should coerce numeric strings and include warnings', () => {
      const result = validateToolCall('create_shape', {
        intent: 'test',
        shape: { _type: 'text', x: '100', y: '200', shapeId: 'a' },
      });
      expect(result.success).toBe(true);
      if (result.success) {
        const data = result.data as any;
        expect(data.shape.x).toBe(100);
        expect(data.shape.y).toBe(200);
        expect(result.warnings).toBeDefined();
        expect(result.warnings!.map(w => w.path)).toContain('shape.x');
        expect(result.warnings!.map(w => w.path)).toContain('shape.y');
      }
    });

    it('should coerce cased text shape enum values and include warnings', () => {
      const result = validateToolCall('create_shape', {
        intent: 'test',
        shape: { _type: 'text', x: 0, y: 0, shapeId: 'a', color: 'Blue', anchor: 'Top-Left' },
      });
      expect(result.success).toBe(true);
      if (result.success) {
        const data = result.data as any;
        expect(data.shape.color).toBe('blue');
        expect(data.shape.anchor).toBe('top-left');
        expect(result.warnings).toBeDefined();
        expect(result.warnings!.map(w => w.path)).toContain('shape.color');
      }
    });

    it('should coerce cased fill enum on geo shapes', () => {
      const result = validateToolCall('create_shape', {
        intent: 'test',
        shape: { _type: 'rectangle', x: 0, y: 0, shapeId: 'a', fill: 'Solid' },
      });
      expect(result.success).toBe(true);
      if (result.success) {
        const data = result.data as any;
        expect(data.shape.fill).toBe('solid');
        expect(result.warnings).toBeDefined();
        expect(result.warnings!.map(w => w.path)).toContain('shape.fill');
      }
    });

    it('should still reject missing required fields even with coercion', () => {
      const result = validateToolCall('create_shape', { intent: 'hi' });
      expect(result.success).toBe(false);
    });

    it('should include error details when validation fails', () => {
      const result = validateToolCall('create_shape', { intent: 'hi' });
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error).toBeDefined();
        expect(result.error!.length).toBeGreaterThan(0);
      }
    });

    it('should default x and y to 0 for text shapes when omitted', () => {
      const result = validateToolCall('create_shape', {
        intent: 'test',
        shape: { _type: 'text', shapeId: 'no-coords' },
      });
      expect(result.success).toBe(true);
      if (result.success) {
        const shape = (result.data as any).shape;
        expect(shape.x).toBe(0);
        expect(shape.y).toBe(0);
        expect(shape.shapeId).toBe('no-coords');
      }
    });

    it('should default x and y to 0 for note shapes when omitted', () => {
      const result = validateToolCall('create_shape', {
        intent: 'test',
        shape: { _type: 'note', shapeId: 'note-no-coords' },
      });
      expect(result.success).toBe(true);
      if (result.success) {
        const shape = (result.data as any).shape;
        expect(shape.x).toBe(0);
        expect(shape.y).toBe(0);
      }
    });

    it('should default x and y to 0 for geo shapes when omitted', () => {
      const result = validateToolCall('create_shape', {
        intent: 'test',
        shape: { _type: 'rectangle', shapeId: 'rect-no-coords' },
      });
      expect(result.success).toBe(true);
      if (result.success) {
        const shape = (result.data as any).shape;
        expect(shape.x).toBe(0);
        expect(shape.y).toBe(0);
      }
    });

    it('should coerce create_shape tool name and include error details on bad data', () => {
      const result = validateToolCall('CreateShape', { intent: 'hi' });
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error).toBeDefined();
      }
    });

    it('should coerce update_shape tool name and include error details on bad data', () => {
      const result = validateToolCall('UpdateShape', { intent: 'move' });
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error).toBeDefined();
      }
    });

    it('should coerce update_shape tool name and numeric update args', () => {
      const result = validateToolCall('UpdateShape', {
        intent: 'move',
        update: { shapeId: 'abc', x: '50', y: '100', color: 'Red' },
      });
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.name).toBe('update_shape');
        const data = result.data as any;
        expect(data.update.x).toBe(50);
        expect(data.update.y).toBe(100);
        expect(data.update.color).toBe('red');
        expect(result.warnings).toBeDefined();
      }
    });

    it('should coerce delete_shape tool name', () => {
      const result = validateToolCall('DeleteShape', {
        intent: 'remove',
        shapeId: 'abc',
      });
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.name).toBe('delete_shape');
        expect(result.warnings).toBeDefined();
        expect(result.warnings!.map(w => w.path)).toContain('toolName');
      }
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
      expect(shape.props.text).toBeUndefined();
      expect(shape.props.color).toBe('blue');
      expect(shape.props.align).toBe('middle');
      expect(shape.props.labelColor).toBe('black');
      expect(shape.props.richText).toBeDefined();
      expect(shape.props.richText.type).toBe('doc');
      expect(shape.props.richText.content[0].content[0].text).toBe('Note text');
      expect(shape.props.fontSizeAdjustment).toBe(0);
      expect(shape.props.url).toBe('');
    });

    it('should strip LLM-emitted arrow-only fields from note shape', () => {
      const doc = makeDoc();
      applyToolCall(doc, 'create_shape', {
        intent: 'Add note with wrong fields',
        shape: {
          _type: 'note', text: 'Note with extra', color: 'green', note: '', shapeId: 'note-extra',
          x1: 100, y1: 200, x2: 300, y2: 400, fromId: 'rect-1', toId: 'rect-2'
        }
      } as unknown as ToolCallArgs);

      const shape = doc.records['shape:note-extra'] as any;
      expect(shape).toBeDefined();
      expect(shape.type).toBe('note');
      // Placement algorithm assigns computed coordinates for empty canvas
      expect(typeof shape.x).toBe('number');
      expect(typeof shape.y).toBe('number');
      expect(shape.props.text).toBeUndefined();
      expect(shape.props.richText.content[0].content[0].text).toBe('Note with extra');
      expect((shape as any).x1).toBeUndefined();
      expect((shape as any).y1).toBeUndefined();
      expect((shape as any).fromId).toBeUndefined();
      expect((shape as any).toId).toBeUndefined();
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
      expect(shape.props.text).toBeUndefined();
      expect(shape.props.richText).toBeDefined();
      expect(shape.props.richText.type).toBe('doc');
      expect(shape.props.fontSizeAdjustment).toBe(0);
      expect(shape.props.url).toBe('');
    });

    it('should strip LLM-emitted arrow-only fields from geo shape', () => {
      const doc = makeDoc();
      applyToolCall(doc, 'create_shape', {
        intent: 'Add geo with wrong fields',
        shape: {
          _type: 'rectangle', w: 200, h: 100, color: 'blue', fill: 'none', note: '', shapeId: 'geo-extra',
          x1: 50, y1: 60, x2: 250, y2: 160, fromId: 'a', toId: 'b'
        }
      } as unknown as ToolCallArgs);

      const shape = doc.records['shape:geo-extra'] as any;
      expect(shape).toBeDefined();
      expect(shape.type).toBe('geo');
      // Placement algorithm assigns computed coordinates for empty canvas
      expect(typeof shape.x).toBe('number');
      expect(typeof shape.y).toBe('number');
      expect(shape.props.text).toBeUndefined();
      expect((shape as any).x1).toBeUndefined();
      expect((shape as any).x2).toBeUndefined();
      expect((shape as any).fromId).toBeUndefined();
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
        shape: { _type: 'arrow', x1: 0, y1: 0, x2: 100, y2: 100, color: 'black', note: '', shapeId: 'arr-1', fromId: null, toId: null }
      });

      const shape = doc.records['shape:arr-1'] as any;
      expect(shape.type).toBe('arrow');
      expect(shape.props.text).toBeUndefined();
      expect(shape.props.start).toBeDefined();
      expect(typeof shape.props.start.x).toBe('number');
      expect(shape.props.end).toBeDefined();
      expect(typeof shape.props.end.x).toBe('number');
      expect(shape.props.arrowheadEnd).toBe('arrow');
      expect(shape.props.labelColor).toBe('black');
      expect(shape.props.richText).toBeDefined();
      expect(shape.props.richText.type).toBe('doc');
      expect(shape.props.fontSizeAdjustment).toBe(0);
    });

    it('should create arrow binding records when fromId and toId are set', () => {
      const doc = makeDoc();
      applyToolCall(doc, 'create_shape', {
        intent: 'Connect nodes',
        shape: { _type: 'arrow', x1: 0, y1: 0, x2: 200, y2: 100, color: 'black', note: '', shapeId: 'arr-bound', fromId: 'src', toId: 'dst' }
      });

      const shape = doc.records['shape:arr-bound'] as any;
      expect(shape).toBeDefined();
      expect(shape.type).toBe('arrow');

      const startBinding = doc.records['binding:arr-bound:start'] as any;
      expect(startBinding).toBeDefined();
      expect(startBinding.typeName).toBe('binding');
      expect(startBinding.type).toBe('arrow');
      expect(startBinding.fromId).toBe('shape:arr-bound');
      expect(startBinding.toId).toBe('shape:src');
      expect(startBinding.props.terminal).toBe('start');
      expect(startBinding.props.normalizedAnchor).toEqual({ x: 0.5, y: 0.5 });

      const endBinding = doc.records['binding:arr-bound:end'] as any;
      expect(endBinding).toBeDefined();
      expect(endBinding.typeName).toBe('binding');
      expect(endBinding.fromId).toBe('shape:arr-bound');
      expect(endBinding.toId).toBe('shape:dst');
      expect(endBinding.props.terminal).toBe('end');
    });

    it('should create only start binding when only fromId is set', () => {
      const doc = makeDoc();
      applyToolCall(doc, 'create_shape', {
        intent: 'Connect',
        shape: { _type: 'arrow', x1: 0, y1: 0, x2: 100, y2: 50, color: 'black', note: '', shapeId: 'arr-start', fromId: 'src', toId: null }
      });

      expect(doc.records['binding:arr-start:start']).toBeDefined();
      expect(doc.records['binding:arr-start:end']).toBeUndefined();
    });

    it('should create only end binding when only toId is set', () => {
      const doc = makeDoc();
      applyToolCall(doc, 'create_shape', {
        intent: 'Connect',
        shape: { _type: 'arrow', x1: 0, y1: 0, x2: 100, y2: 50, color: 'black', note: '', shapeId: 'arr-end', fromId: null, toId: 'dst' }
      });

      expect(doc.records['binding:arr-end:start']).toBeUndefined();
      expect(doc.records['binding:arr-end:end']).toBeDefined();
    });

    it('should create no bindings when fromId and toId are null', () => {
      const doc = makeDoc();
      applyToolCall(doc, 'create_shape', {
        intent: 'Plain arrow',
        shape: { _type: 'arrow', x1: 0, y1: 0, x2: 100, y2: 50, color: 'black', note: '', shapeId: 'arr-plain', fromId: null, toId: null }
      });

      expect(doc.records['shape:arr-plain']).toBeDefined();
      expect(doc.records['binding:arr-plain:start']).toBeUndefined();
      expect(doc.records['binding:arr-plain:end']).toBeUndefined();
    });

    it('should create a line shape with points', () => {
      const doc = makeDoc();
      applyToolCall(doc, 'create_shape', {
        intent: 'Draw separator',
        shape: { _type: 'line', x1: 0, y1: 0, x2: 100, y2: 0, color: 'grey', note: '', shapeId: 'line-1' }
      });

      const shape = doc.records['shape:line-1'] as any;
      expect(shape.type).toBe('line');
      expect(shape.props.points).toBeDefined();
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
      expect(shape.props.richText).toBeDefined();
      expect(shape.props.richText.content[0].content[0].text).toBe('new text');
      expect(shape.x).toBe(50);
      expect(shape.props.color).toBe('red');
    });

    it('should update a note shape text via richText, not text prop', () => {
      const doc = makeDoc();
      doc.records['shape:my-note'] = {
        id: 'shape:my-note',
        type: 'note',
        x: 0, y: 0,
        props: { richText: '', color: 'black' }
      };

      applyToolCall(doc, 'update_shape', {
        intent: 'Update note',
        update: { shapeId: 'my-note', text: 'updated note content' }
      });

      const shape = doc.records['shape:my-note'] as any;
      expect(shape.props.text).toBeUndefined();
      expect(shape.props.richText).toBeDefined();
      expect(shape.props.richText.content[0].content[0].text).toBe('updated note content');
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
      expect(() => applyToolCall(null as any, 'create_shape', {} as unknown as ToolCallArgs)).not.toThrow();
    });
  });
});
