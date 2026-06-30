import { describe, it, expect } from 'vitest';
import { validateToolCall, applyToolCall } from './index';
import type { ToolCallArgs } from './index';
import { WhiteboardDoc } from '../schemas/automerge';

describe('Shared Distiller Logic (TLDraw Agent Kit)', () => {
  describe('validateToolCall', () => {
    it('should validate a full text shape via create_concept and return coerced data', () => {
      const args = {
        intent: 'test',
        _type: 'text',
        text: 'Hello',
        x: 0,
        y: 0,
        anchor: 'center',
        note: 'test',
        color: 'black',
        shapeId: 'test-id',
        maxWidth: null
      };
      const result = validateToolCall('create_concept', args);
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.name).toBe('create_concept');
        const data = result.data as any;
        expect(data._type).toBe('text');
      }
    });

    it('should validate minimal text shape via create_concept with defaults filled', () => {
      const args = {
        intent: 'test',
        _type: 'text',
        x: 0,
        y: 0,
        shapeId: 'def'
      };
      const result = validateToolCall('create_concept', args);
      expect(result.success).toBe(true);
      if (result.success) {
        const data = result.data as any;
        expect(data.text).toBe('');
        expect(data.anchor).toBe('top-left');
        expect(data.color).toBe('black');
        expect(data.note).toBe('');
        expect(data.maxWidth).toBe(null);
      }
    });

    it('should validate a rectangle shape via create_concept with defaults for w, h, fill', () => {
      const args = {
        intent: 'test',
        _type: 'rectangle',
        x: 10,
        y: 20,
        shapeId: 'abc'
      };
      const result = validateToolCall('create_concept', args);
      expect(result.success).toBe(true);
      if (result.success) {
        const data = result.data as any;
        expect(data.w).toBe(200);
        expect(data.h).toBe(100);
        expect(data.fill).toBe('none');
        expect(data.color).toBe('black');
        expect(data.note).toBe('');
      }
    });

    it('should validate an arrow via create_arrow with required fromId and toId', () => {
      const args = {
        intent: 'test',
        shapeId: 'arr-1',
        fromId: 'src',
        toId: 'dst'
      };
      const result = validateToolCall('create_arrow', args);
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.name).toBe('create_arrow');
        const data = result.data as any;
        expect(data.shapeId).toBe('arr-1');
        expect(data.fromId).toBe('src');
        expect(data.toId).toBe('dst');
      }
    });

    it('should reject create_arrow with missing fromId', () => {
      const args = {
        intent: 'test',
        shapeId: 'arr-1',
        toId: 'dst'
      };
      const result = validateToolCall('create_arrow', args);
      expect(result.success).toBe(false);
    });

    it('should reject create_arrow with missing toId', () => {
      const args = {
        intent: 'test',
        shapeId: 'arr-1',
        fromId: 'src'
      };
      const result = validateToolCall('create_arrow', args);
      expect(result.success).toBe(false);
    });

    it('should validate create_frame with required name', () => {
      const args = {
        intent: 'test',
        shapeId: 'frame-1',
        name: 'My Frame',
      };
      const result = validateToolCall('create_frame', args);
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.name).toBe('create_frame');
        const data = result.data as any;
        expect(data.shapeId).toBe('frame-1');
        expect(data.name).toBe('My Frame');
      }
    });

    it('should reject create_frame with missing name', () => {
      const args = {
        intent: 'test',
        shapeId: 'frame-1',
      };
      const result = validateToolCall('create_frame', args);
      expect(result.success).toBe(false);
    });

    it('should reject create_concept with missing required fields', () => {
      const result = validateToolCall('create_concept', { intent: 'test' });
      expect(result.success).toBe(false);
    });

    it('should reject create_concept with missing _type', () => {
      const result = validateToolCall('create_concept', {
        intent: 'test',
        x: 0, y: 0, shapeId: 'notype'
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

    it('should validate update_shape with arrow-specific fields', () => {
      const result = validateToolCall('update_shape', {
        intent: 'reroute',
        update: { shapeId: 'arrow1', x1: 100, y1: 50, fromId: 'shapeA', toId: null }
      });
      expect(result.success).toBe(true);
      if (result.success) {
        const data = result.data as any;
        expect(data.update.x1).toBe(100);
        expect(data.update.y1).toBe(50);
        expect(data.update.fromId).toBe('shapeA');
        expect(data.update.toId).toBe(null);
      }
    });

    it('should reject unknown tool names', () => {
      const result = validateToolCall('unknown_tool', { intent: 'x' });
      expect(result.success).toBe(false);
    });

    it('should coerce cased tool name and _type and include warnings', () => {
      const result = validateToolCall('CreateConcept', {
        intent: 'test',
        _type: 'Text',
        x: 0, y: 0,
        shapeId: 'a',
      });
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.name).toBe('create_concept');
        expect(result.warnings).toBeDefined();
        expect(result.warnings!.map(w => w.path)).toContain('toolName');
        expect(result.warnings!.map(w => w.path)).toContain('_type');
      }
    });

    it('should coerce numeric strings and include warnings', () => {
      const result = validateToolCall('create_concept', {
        intent: 'test',
        _type: 'text',
        x: '100', y: '200',
        shapeId: 'a',
      });
      expect(result.success).toBe(true);
      if (result.success) {
        const data = result.data as any;
        expect(data.x).toBe(100);
        expect(data.y).toBe(200);
        expect(result.warnings).toBeDefined();
        expect(result.warnings!.map(w => w.path)).toContain('x');
        expect(result.warnings!.map(w => w.path)).toContain('y');
      }
    });

    it('should coerce cased text shape enum values and include warnings', () => {
      const result = validateToolCall('create_concept', {
        intent: 'test',
        _type: 'text',
        x: 0, y: 0,
        shapeId: 'a',
        color: 'Blue',
        anchor: 'Top-Left',
      });
      expect(result.success).toBe(true);
      if (result.success) {
        const data = result.data as any;
        expect(data.color).toBe('blue');
        expect(data.anchor).toBe('top-left');
        expect(result.warnings).toBeDefined();
        expect(result.warnings!.map(w => w.path)).toContain('color');
      }
    });

    it('should coerce cased fill enum on geo shapes', () => {
      const result = validateToolCall('create_concept', {
        intent: 'test',
        _type: 'rectangle',
        x: 0, y: 0,
        shapeId: 'a',
        fill: 'Solid',
      });
      expect(result.success).toBe(true);
      if (result.success) {
        const data = result.data as any;
        expect(data.fill).toBe('solid');
        expect(result.warnings).toBeDefined();
        expect(result.warnings!.map(w => w.path)).toContain('fill');
      }
    });

    it('should still reject missing required fields even with coercion', () => {
      const result = validateToolCall('create_concept', { intent: 'hi' });
      expect(result.success).toBe(false);
    });

    it('should include error details when validation fails', () => {
      const result = validateToolCall('create_concept', { intent: 'hi' });
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error).toBeDefined();
        expect(result.error!.length).toBeGreaterThan(0);
      }
    });

    it('should default x and y to 0 for text shapes via create_concept when omitted', () => {
      const result = validateToolCall('create_concept', {
        intent: 'test',
        _type: 'text',
        shapeId: 'no-coords',
      });
      expect(result.success).toBe(true);
      if (result.success) {
        const data = result.data as any;
        expect(data.x).toBe(0);
        expect(data.y).toBe(0);
        expect(data.shapeId).toBe('no-coords');
      }
    });

    it('should default x and y to 0 for note shapes via create_concept when omitted', () => {
      const result = validateToolCall('create_concept', {
        intent: 'test',
        _type: 'note',
        shapeId: 'note-no-coords',
      });
      expect(result.success).toBe(true);
      if (result.success) {
        const data = result.data as any;
        expect(data.x).toBe(0);
        expect(data.y).toBe(0);
      }
    });

    it('should default x and y to 0 for geo shapes via create_concept when omitted', () => {
      const result = validateToolCall('create_concept', {
        intent: 'test',
        _type: 'rectangle',
        shapeId: 'rect-no-coords',
      });
      expect(result.success).toBe(true);
      if (result.success) {
        const data = result.data as any;
        expect(data.x).toBe(0);
        expect(data.y).toBe(0);
      }
    });

    it('should coerce create_concept tool name and include error details on bad data', () => {
      const result = validateToolCall('CreateConcept', { intent: 'hi' });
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

    it('should coerce CreateArrow tool name', () => {
      const result = validateToolCall('CreateArrow', {
        intent: 'connect',
        shapeId: 'arr',
        fromId: 'a',
        toId: 'b',
      });
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.name).toBe('create_arrow');
      }
    });

    it('should coerce CreateFrame tool name', () => {
      const result = validateToolCall('CreateFrame', {
        intent: 'organize',
        shapeId: 'frm',
        name: 'My Frame',
      });
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.name).toBe('create_frame');
      }
    });

    it('should keep create_shape as deprecated alias for backward compat', () => {
      const result = validateToolCall('create_shape', {
        intent: 'test',
        shape: { _type: 'text', x: 0, y: 0, shapeId: 'a' },
      });
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.name).toBe('create_shape');
      }
    });
  });

  describe('applyToolCall', () => {
    function makeDoc(): WhiteboardDoc {
      return { records: {}, meta: { lobbyId: 'test', createdAt: '', updatedAt: '' } };
    }

    it('should create a text shape via create_concept with correct tldraw structure', () => {
      const doc = makeDoc();
      applyToolCall(doc, 'create_concept', {
        intent: 'Add a summary',
        _type: 'text',
        text: 'Test Node',
        x: 150,
        y: 250,
        anchor: 'top-left',
        color: 'black',
        note: 'Summary of the discussion',
        shapeId: 'node-1',
        maxWidth: null
      });

      const shape = doc.records['shape:node-1'] as any;
      expect(shape).toBeDefined();
      expect(shape.type).toBe('text');
      expect(shape.props.richText).toBeDefined();
      expect(shape.props.font).toBe('draw');
      expect(shape.meta.note).toBe('Summary of the discussion');
      expect(shape.rotation).toBe(0);
    });

    it('should create a note shape via create_concept', () => {
      const doc = makeDoc();
      applyToolCall(doc, 'create_concept', {
        intent: 'Add note',
        _type: 'note',
        text: 'Note text',
        x: 0, y: 0,
        color: 'blue',
        note: '',
        shapeId: 'note-1',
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
      applyToolCall(doc, 'create_concept', {
        intent: 'Add note with wrong fields',
        _type: 'note',
        text: 'Note with extra',
        color: 'green',
        note: '',
        shapeId: 'note-extra',
        x1: 100, y1: 200, x2: 300, y2: 400,
        fromId: 'rect-1',
        toId: 'rect-2',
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

    it('should create a geo shape (rectangle) via create_concept with correct tldraw type mapping', () => {
      const doc = makeDoc();
      applyToolCall(doc, 'create_concept', {
        intent: 'Add box',
        _type: 'rectangle',
        x: 10, y: 20,
        w: 300, h: 150,
        color: 'red',
        fill: 'none',
        note: '',
        shapeId: 'rect-1',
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
      expect(shape.props.url).toBe('');
    });

    it('should strip LLM-emitted arrow-only fields from geo shape via create_concept', () => {
      const doc = makeDoc();
      applyToolCall(doc, 'create_concept', {
        intent: 'Add geo with wrong fields',
        _type: 'rectangle',
        w: 200, h: 100,
        color: 'blue',
        fill: 'none',
        note: '',
        shapeId: 'geo-extra',
        x1: 50, y1: 60, x2: 250, y2: 160,
        fromId: 'a', toId: 'b',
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

    it('should create an ellipse via create_concept as geo shape', () => {
      const doc = makeDoc();
      applyToolCall(doc, 'create_concept', {
        intent: 'Add circle',
        _type: 'ellipse',
        x: 0, y: 0,
        w: 100, h: 100,
        color: 'green',
        fill: 'solid',
        note: '',
        shapeId: 'ell-1',
      });

      const shape = doc.records['shape:ell-1'] as any;
      expect(shape.type).toBe('geo');
      expect(shape.props.geo).toBe('ellipse');
      expect(shape.props.fill).toBe('solid');
    });

    it('should create an arrow shape via create_arrow with start/end points', () => {
      const doc = makeDoc();
      applyToolCall(doc, 'create_arrow', {
        intent: 'Connect ideas',
        shapeId: 'arr-1',
        fromId: 'src',
        toId: 'dst',
        color: 'black',
        note: '',
      });

      const shape = doc.records['shape:arr-1'] as any;
      expect(shape.type).toBe('arrow');
      expect(shape.props.text).toBe('');
      expect(shape.props.start).toBeDefined();
      expect(typeof shape.props.start.x).toBe('number');
      expect(shape.props.end).toBeDefined();
      expect(typeof shape.props.end.x).toBe('number');
      expect(shape.props.arrowheadEnd).toBe('arrow');
      expect(shape.props.labelColor).toBe('black');
      expect(shape.props.kind).toBe('arc');
      expect(shape.props.labelPosition).toBe(0.5);
      expect(shape.props.elbowMidPoint).toBe(0.5);
    });

    it('should create arrow binding records via create_arrow when fromId and toId are set', () => {
      const doc = makeDoc();
      applyToolCall(doc, 'create_arrow', {
        intent: 'Connect nodes',
        shapeId: 'arr-bound',
        fromId: 'src',
        toId: 'dst',
        color: 'black',
        note: '',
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
      expect(startBinding.props.snap).toBe('none');
      expect(startBinding.props.normalizedAnchor).toEqual({ x: 0.5, y: 0.5 });

      const endBinding = doc.records['binding:arr-bound:end'] as any;
      expect(endBinding).toBeDefined();
      expect(endBinding.typeName).toBe('binding');
      expect(endBinding.fromId).toBe('shape:arr-bound');
      expect(endBinding.toId).toBe('shape:dst');
      expect(endBinding.props.terminal).toBe('end');
      expect(endBinding.props.snap).toBe('none');
    });

    it('should delete a shape via delete_shape', () => {
      const doc = makeDoc();
      doc.records['shape:to-delete'] = { id: 'shape:to-delete', type: 'text' };

      applyToolCall(doc, 'delete_shape', { intent: 'cleanup', shapeId: 'to-delete' });
      expect(doc.records['shape:to-delete']).toBeUndefined();
    });

    it('should delete arrow binding records when arrow is deleted', () => {
      const doc = makeDoc();
      applyToolCall(doc, 'create_arrow', {
        intent: 'Connect',
        shapeId: 'arr-del',
        fromId: 'src',
        toId: 'dst',
        color: 'black',
        note: '',
      });

      expect(doc.records['binding:arr-del:start']).toBeDefined();
      expect(doc.records['binding:arr-del:end']).toBeDefined();

      applyToolCall(doc, 'delete_shape', { intent: 'cleanup', shapeId: 'arr-del' });

      expect(doc.records['shape:arr-del']).toBeUndefined();
      expect(doc.records['binding:arr-del:start']).toBeUndefined();
      expect(doc.records['binding:arr-del:end']).toBeUndefined();
    });

    it('should not remove unrelated bindings when deleting a non-arrow shape', () => {
      const doc = makeDoc();
      applyToolCall(doc, 'create_arrow', {
        intent: 'Connect',
        shapeId: 'arr-keep',
        fromId: 'src',
        toId: 'dst',
        color: 'black',
        note: '',
      });
      doc.records['shape:rect-1'] = { id: 'shape:rect-1', typeName: 'shape', type: 'rectangle' };

      expect(doc.records['binding:arr-keep:start']).toBeDefined();
      expect(doc.records['binding:arr-keep:end']).toBeDefined();

      applyToolCall(doc, 'delete_shape', { intent: 'cleanup', shapeId: 'rect-1' });

      expect(doc.records['shape:rect-1']).toBeUndefined();
      expect(doc.records['binding:arr-keep:start']).toBeDefined();
      expect(doc.records['binding:arr-keep:end']).toBeDefined();
    });

    it('should perform full arrow lifecycle: create_concept → create_arrow → update → delete', () => {
      const doc = makeDoc();

      // Step 1: Create shapes A and B
      applyToolCall(doc, 'create_concept', {
        intent: 'Create source',
        _type: 'text',
        shapeId: 'life-A',
        x: 0, y: 0,
        text: 'Concept A',
      } as unknown as ToolCallArgs);
      applyToolCall(doc, 'create_concept', {
        intent: 'Create target',
        _type: 'rectangle',
        shapeId: 'life-B',
        x: 300, y: 0,
      } as unknown as ToolCallArgs);

      // Step 2: Create arrow connecting A → B
      applyToolCall(doc, 'create_arrow', {
        intent: 'Connect',
        shapeId: 'life-arr',
        fromId: 'life-A',
        toId: 'life-B',
        color: 'blue',
        note: '',
      } as unknown as ToolCallArgs);

      expect(doc.records['shape:life-arr']).toBeDefined();
      expect(doc.records['binding:life-arr:start']).toBeDefined();
      expect(doc.records['binding:life-arr:end']).toBeDefined();
      expect((doc.records['binding:life-arr:start'] as any).toId).toBe('shape:life-A');
      expect((doc.records['binding:life-arr:end'] as any).toId).toBe('shape:life-B');

      // Step 3: Create shape C and reroute arrow B → C
      applyToolCall(doc, 'create_concept', {
        intent: 'Create new target',
        _type: 'ellipse',
        shapeId: 'life-C',
        x: 500, y: 0,
      } as unknown as ToolCallArgs);
      applyToolCall(doc, 'update_shape', {
        intent: 'Reroute to C',
        update: { shapeId: 'life-arr', toId: 'life-C', text: 'updated label' },
      } as unknown as ToolCallArgs);

      expect((doc.records['binding:life-arr:end'] as any).toId).toBe('shape:life-C');
      expect((doc.records['shape:life-arr'] as any).props.text).toBe('updated label');
      // Start binding should still point to A
      expect((doc.records['binding:life-arr:start'] as any).toId).toBe('shape:life-A');

      // Step 4: Delete arrow — all 3 records cleaned up
      applyToolCall(doc, 'delete_shape', { intent: 'Cleanup', shapeId: 'life-arr' });

      expect(doc.records['shape:life-arr']).toBeUndefined();
      expect(doc.records['binding:life-arr:start']).toBeUndefined();
      expect(doc.records['binding:life-arr:end']).toBeUndefined();
      // Non-arrow shapes still exist
      expect(doc.records['shape:life-A']).toBeDefined();
      expect(doc.records['shape:life-B']).toBeDefined();
      expect(doc.records['shape:life-C']).toBeDefined();
    });

    it('should create multi-arrow chain topology A→B→C via create_arrow', () => {
      const doc = makeDoc();

      // Create 3 shapes
      applyToolCall(doc, 'create_concept', {
        intent: 'Node A',
        _type: 'text',
        shapeId: 'chain-A',
        x: 0, y: 0,
        text: 'A',
      } as unknown as ToolCallArgs);
      applyToolCall(doc, 'create_concept', {
        intent: 'Node B',
        _type: 'rectangle',
        shapeId: 'chain-B',
        x: 200, y: 0,
      } as unknown as ToolCallArgs);
      applyToolCall(doc, 'create_concept', {
        intent: 'Node C',
        _type: 'ellipse',
        shapeId: 'chain-C',
        x: 400, y: 0,
      } as unknown as ToolCallArgs);

      // Create arrow A → B
      applyToolCall(doc, 'create_arrow', {
        intent: 'Connect A→B',
        shapeId: 'chain-AB',
        fromId: 'chain-A',
        toId: 'chain-B',
        color: 'black',
        note: '',
      } as unknown as ToolCallArgs);
      // Create arrow B → C
      applyToolCall(doc, 'create_arrow', {
        intent: 'Connect B→C',
        shapeId: 'chain-BC',
        fromId: 'chain-B',
        toId: 'chain-C',
        color: 'black',
        note: '',
      } as unknown as ToolCallArgs);

      // Verify topology
      const abStart = doc.records['binding:chain-AB:start'] as any;
      const abEnd = doc.records['binding:chain-AB:end'] as any;
      const bcStart = doc.records['binding:chain-BC:start'] as any;
      const bcEnd = doc.records['binding:chain-BC:end'] as any;

      expect(abStart.toId).toBe('shape:chain-A');
      expect(abEnd.toId).toBe('shape:chain-B');
      expect(bcStart.toId).toBe('shape:chain-B');
      expect(bcEnd.toId).toBe('shape:chain-C');

      // Shape B is referenced by 2 bindings (one as target, one as source anchor)
      expect(abEnd.toId).toBe('shape:chain-B');
      expect(bcStart.toId).toBe('shape:chain-B');
    });

    it('should create a frame shape via create_frame', () => {
      const doc = makeDoc();
      applyToolCall(doc, 'create_frame', {
        intent: 'Organize concepts',
        shapeId: 'frame-1',
        name: 'Scientific Concepts',
        color: 'violet',
        note: '',
      });

      const shape = doc.records['shape:frame-1'] as any;
      expect(shape.type).toBe('frame');
      expect(shape.props.name).toBe('Scientific Concepts');
      expect(shape.props.color).toBe('violet');
    });

    it('should create a frame shape with explicit dimensions', () => {
      const doc = makeDoc();
      applyToolCall(doc, 'create_frame', {
        intent: 'Organize concepts',
        shapeId: 'frame-2',
        name: 'Test Frame',
        x: 50, y: 100,
        w: 600, h: 400,
        color: 'light-blue',
      });

      const shape = doc.records['shape:frame-2'] as any;
      expect(shape.type).toBe('frame');
      expect(shape.props.name).toBe('Test Frame');
      expect(shape.props.w).toBe(600);
      expect(shape.props.h).toBe(400);
    });

    it('should handle null doc gracefully', () => {
      expect(() => applyToolCall(null as any, 'create_concept', {} as unknown as ToolCallArgs)).not.toThrow();
    });
  });

  describe('reject empty intent at schema level (.min(1))', () => {
    it('should reject create_concept with empty intent', () => {
      const result = validateToolCall('create_concept', {
        intent: '', _type: 'text', shapeId: 'empty-intent-1',
      });
      expect(result.success).toBe(false);
    });

    it('should reject create_arrow with empty intent', () => {
      const result = validateToolCall('create_arrow', {
        intent: '', shapeId: 'empty-arrow', fromId: 'a', toId: 'b',
      });
      expect(result.success).toBe(false);
    });

    it('should reject create_frame with empty intent', () => {
      const result = validateToolCall('create_frame', {
        intent: '', shapeId: 'empty-frame', name: 'Test',
      });
      expect(result.success).toBe(false);
    });

    it('should reject update_shape with empty intent', () => {
      const result = validateToolCall('update_shape', {
        intent: '', update: { shapeId: 'test' },
      });
      expect(result.success).toBe(false);
    });

    it('should reject delete_shape with empty intent', () => {
      const result = validateToolCall('delete_shape', {
        intent: '', shapeId: 'test',
      });
      expect(result.success).toBe(false);
    });

    it('should still accept create_concept with non-empty intent', () => {
      const result = validateToolCall('create_concept', {
        intent: 'non-empty intent', _type: 'text', shapeId: 'valid-intent',
        x: 0, y: 0,
      });
      expect(result.success).toBe(true);
    });
  });
});
