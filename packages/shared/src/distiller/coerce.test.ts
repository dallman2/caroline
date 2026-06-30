import { describe, it, expect } from 'vitest';
import { coerceDistillerArgs } from './coerce';

describe('coerceDistillerArgs', () => {
  describe('tool name normalization', () => {
    it('lowercases tool name', () => {
      const result = coerceDistillerArgs('CreateConcept', { intent: 'test', _type: 'text', x: 0, y: 0, shapeId: 'a' });
      expect(result.coercedToolName).toBe('create_concept');
      expect(result.warnings).toContainEqual({ path: 'toolName', original: 'CreateConcept', coerced: 'create_concept', reason: 'case_normalization' });
    });

    it('normalizes hyphenated tool name', () => {
      const result = coerceDistillerArgs('create-concept', { intent: 'test', _type: 'text', x: 0, y: 0, shapeId: 'a' });
      expect(result.coercedToolName).toBe('create_concept');
      expect(result.warnings).toContainEqual({ path: 'toolName', original: 'create-concept', coerced: 'create_concept', reason: 'case_normalization' });
    });

    it('normalizes tool name with no separator', () => {
      const result = coerceDistillerArgs('createconcept', { intent: 'test', _type: 'text', x: 0, y: 0, shapeId: 'a' });
      expect(result.coercedToolName).toBe('create_concept');
      expect(result.warnings).toContainEqual({ path: 'toolName', original: 'createconcept', coerced: 'create_concept', reason: 'case_normalization' });
    });

    it('normalizes tool name with spaces', () => {
      const result = coerceDistillerArgs('Create Concept', { intent: 'test', _type: 'text', x: 0, y: 0, shapeId: 'a' });
      expect(result.coercedToolName).toBe('create_concept');
      expect(result.warnings).toContainEqual({ path: 'toolName', original: 'Create Concept', coerced: 'create_concept', reason: 'case_normalization' });
    });

    it('normalizes create_arrow tool name', () => {
      const result = coerceDistillerArgs('CreateArrow', { intent: 'test', shapeId: 'a', fromId: 'b', toId: 'c' });
      expect(result.coercedToolName).toBe('create_arrow');
    });

    it('normalizes create_frame tool name', () => {
      const result = coerceDistillerArgs('CreateFrame', { intent: 'test', shapeId: 'a', name: 'Test' });
      expect(result.coercedToolName).toBe('create_frame');
    });

    it('normalizes create_shape tool name (deprecated)', () => {
      const result = coerceDistillerArgs('CreateShape', { intent: 'test', shape: { _type: 'text', x: 0, y: 0, shapeId: 'a' } });
      expect(result.coercedToolName).toBe('create_shape');
    });

    it('normalizes update shape tool name', () => {
      const result = coerceDistillerArgs('UpdateShape', { intent: 'test', update: { shapeId: 'b' } });
      expect(result.coercedToolName).toBe('update_shape');
    });

    it('normalizes delete shape tool name', () => {
      const result = coerceDistillerArgs('delete-shape', { intent: 'test', shapeId: 'b' });
      expect(result.coercedToolName).toBe('delete_shape');
    });

    it('leaves unknown tool name unchanged', () => {
      const result = coerceDistillerArgs('draw_shape', { intent: 'test', shapeId: 'b' });
      expect(result.coercedToolName).toBe('draw_shape');
      expect(result.warnings).toHaveLength(0);
    });

    it('no warning for already correct tool name', () => {
      const result = coerceDistillerArgs('create_concept', { intent: 'test', _type: 'text', x: 0, y: 0, shapeId: 'a' });
      expect(result.coercedToolName).toBe('create_concept');
      const toolNameWarnings = result.warnings.filter(w => w.path === 'toolName');
      expect(toolNameWarnings).toHaveLength(0);
    });
  });

  describe('enum field casing normalization', () => {
    it('lowercases _type literal', () => {
      const result = coerceDistillerArgs('create_concept', {
        intent: 'test',
        _type: 'Text',
        x: 0, y: 0, shapeId: 'a',
      });
      expect(result.coerced).toMatchObject({
        intent: 'test',
        _type: 'text',
        x: 0, y: 0, shapeId: 'a',
      });
      expect(result.warnings).toContainEqual({ path: '_type', original: 'Text', coerced: 'text', reason: 'case_normalization' });
    });

    it('lowercases _type for geo shapes', () => {
      const result = coerceDistillerArgs('create_concept', {
        intent: 'test',
        _type: 'Rectangle',
        x: 0, y: 0, shapeId: 'a',
      });
      expect(result.coerced['_type']).toBe('rectangle');
      expect(result.warnings).toContainEqual({ path: '_type', original: 'Rectangle', coerced: 'rectangle', reason: 'case_normalization' });
    });

    it('lowercases color enum', () => {
      const result = coerceDistillerArgs('create_concept', {
        intent: 'test',
        _type: 'text',
        x: 0, y: 0, shapeId: 'a',
        color: 'Light-Red',
      });
      expect(result.coerced['color']).toBe('light-red');
      expect(result.warnings).toContainEqual({ path: 'color', original: 'Light-Red', coerced: 'light-red', reason: 'case_normalization' });
    });

    it('lowercases anchor enum', () => {
      const result = coerceDistillerArgs('create_concept', {
        intent: 'test',
        _type: 'text',
        x: 0, y: 0, shapeId: 'a',
        anchor: 'Top-Left',
      });
      expect(result.coerced['anchor']).toBe('top-left');
      expect(result.warnings).toContainEqual({ path: 'anchor', original: 'Top-Left', coerced: 'top-left', reason: 'case_normalization' });
    });

    it('lowercases fill enum', () => {
      const result = coerceDistillerArgs('create_concept', {
        intent: 'test',
        _type: 'rectangle',
        x: 0, y: 0, shapeId: 'a',
        fill: 'Solid',
      });
      expect(result.coerced['fill']).toBe('solid');
      expect(result.warnings).toContainEqual({ path: 'fill', original: 'Solid', coerced: 'solid', reason: 'case_normalization' });
    });

    it('lowercases already correct enum (no warning)', () => {
      const result = coerceDistillerArgs('create_concept', {
        intent: 'test',
        _type: 'text',
        x: 0, y: 0, shapeId: 'a',
        color: 'light-blue',
      });
      const colorWarnings = result.warnings.filter(w => w.path === 'color');
      expect(colorWarnings).toHaveLength(0);
    });
  });

  describe('string to number coercion', () => {
    it('coerces string x to number', () => {
      const result = coerceDistillerArgs('create_concept', {
        intent: 'test',
        _type: 'text',
        x: '150', y: 0, shapeId: 'a',
      });
      expect(result.coerced['x']).toBe(150);
      expect(result.warnings).toContainEqual({ path: 'x', original: '150', coerced: 150, reason: 'string_to_number' });
    });

    it('coerces string y to number', () => {
      const result = coerceDistillerArgs('create_concept', {
        intent: 'test',
        _type: 'text',
        x: 0, y: '100.5', shapeId: 'a',
      });
      expect(result.coerced['y']).toBe(100.5);
      expect(result.warnings).toContainEqual({ path: 'y', original: '100.5', coerced: 100.5, reason: 'string_to_number' });
    });

    it('coerces string w to number', () => {
      const result = coerceDistillerArgs('create_concept', {
        intent: 'test',
        _type: 'rectangle',
        x: 0, y: 0, shapeId: 'a',
        w: '200',
      });
      expect(result.coerced['w']).toBe(200);
    });

    it('coerces string h to number', () => {
      const result = coerceDistillerArgs('create_concept', {
        intent: 'test',
        _type: 'rectangle',
        x: 0, y: 0, shapeId: 'a',
        h: '150',
      });
      expect(result.coerced['h']).toBe(150);
    });

    it('coerces negative number string', () => {
      const result = coerceDistillerArgs('create_concept', {
        intent: 'test',
        _type: 'text',
        x: '-50', y: 0, shapeId: 'a',
      });
      expect(result.coerced['x']).toBe(-50);
    });

    it('leaves non-numeric string unchanged', () => {
      const result = coerceDistillerArgs('create_concept', {
        intent: 'test',
        _type: 'text',
        x: 'abc' as unknown as number,
        y: 0, shapeId: 'a',
      });
      expect(result.coerced['x']).toBe('abc');
      expect(result.warnings.filter(w => w.path === 'x')).toHaveLength(0);
    });

    it('coerces arrow coordinate strings', () => {
      const result = coerceDistillerArgs('create_shape', {
        intent: 'test',
        shape: { _type: 'arrow', shapeId: 'a', x1: '0', y1: '50', x2: '300', y2: '200' },
      });
      const shape = result.coerced['shape'] as Record<string, unknown>;
      expect(shape['x1']).toBe(0);
      expect(shape['y1']).toBe(50);
      expect(shape['x2']).toBe(300);
      expect(shape['y2']).toBe(200);
      expect(result.warnings.filter(w => w.reason === 'string_to_number')).toHaveLength(4);
    });

    it('coerces line coordinate strings', () => {
      const result = coerceDistillerArgs('create_shape', {
        intent: 'test',
        shape: { _type: 'line', shapeId: 'a', x1: '10', y1: '20', x2: '100', y2: '0' },
      });
      const shape = result.coerced['shape'] as Record<string, unknown>;
      expect(shape['x1']).toBe(10);
      expect(shape['x2']).toBe(100);
    });

    it('coerces fontSize string', () => {
      const result = coerceDistillerArgs('create_concept', {
        intent: 'test',
        _type: 'text',
        x: 0, y: 0, shapeId: 'a',
        fontSize: '16',
      });
      expect(result.coerced['fontSize']).toBe(16);
      expect(result.warnings).toContainEqual({ path: 'fontSize', original: '16', coerced: 16, reason: 'string_to_number' });
    });
  });

  describe('string null to null coercion', () => {
    it('coerces string "null" to null for fromId on create_arrow', () => {
      const result = coerceDistillerArgs('create_arrow', {
        intent: 'test',
        shapeId: 'a',
        fromId: 'null',
        toId: 'b',
      });
      expect(result.coerced['fromId']).toBe(null);
      expect(result.warnings).toContainEqual({ path: 'fromId', original: 'null', coerced: null, reason: 'null_string' });
    });

    it('coerces string "null" to null for toId on create_arrow', () => {
      const result = coerceDistillerArgs('create_arrow', {
        intent: 'test',
        shapeId: 'a',
        fromId: 'a',
        toId: 'null',
      });
      expect(result.coerced['toId']).toBe(null);
      expect(result.warnings).toContainEqual({ path: 'toId', original: 'null', coerced: null, reason: 'null_string' });
    });

    it('coerces string "null" to null for maxWidth', () => {
      const result = coerceDistillerArgs('create_concept', {
        intent: 'test',
        _type: 'text',
        x: 0, y: 0, shapeId: 'a',
        maxWidth: 'null',
      });
      expect(result.coerced['maxWidth']).toBe(null);
    });

    it('leaves non-null strings for nullable fields unchanged (prefix strip does not apply to non-prefixed)', () => {
      const result = coerceDistillerArgs('create_arrow', {
        intent: 'test',
        shapeId: 'a',
        fromId: 'b',
        toId: 'c',
      });
      expect(result.coerced['fromId']).toBe('b');
      expect(result.warnings).toHaveLength(0);
    });
  });

  describe('fromId / toId prefix stripping', () => {
    it('strips "shape:" prefix from fromId on create_arrow', () => {
      const result = coerceDistillerArgs('create_arrow', {
        intent: 'test',
        shapeId: 'a',
        fromId: 'shape:abc',
        toId: 'xyz',
      });
      expect(result.coerced['fromId']).toBe('abc');
      expect(result.warnings).toContainEqual({ path: 'fromId', original: 'shape:abc', coerced: 'abc', reason: 'strip_prefix' });
    });

    it('strips "shape:" prefix from toId on create_arrow', () => {
      const result = coerceDistillerArgs('create_arrow', {
        intent: 'test',
        shapeId: 'a',
        fromId: 'abc',
        toId: 'shape:xyz',
      });
      expect(result.coerced['toId']).toBe('xyz');
      expect(result.warnings).toContainEqual({ path: 'toId', original: 'shape:xyz', coerced: 'xyz', reason: 'strip_prefix' });
    });

    it('leaves fromId without prefix unchanged', () => {
      const result = coerceDistillerArgs('create_arrow', {
        intent: 'test',
        shapeId: 'a',
        fromId: 'plain-id',
        toId: 'dst',
      });
      expect(result.coerced['fromId']).toBe('plain-id');
      const stripWarnings = result.warnings.filter(w => w.reason === 'strip_prefix');
      expect(stripWarnings).toHaveLength(0);
    });

    it('strips "shape:" prefix from fromId in update args', () => {
      const result = coerceDistillerArgs('update_shape', {
        intent: 'test',
        update: { shapeId: 'arr', fromId: 'shape:target' },
      });
      const update = result.coerced['update'] as Record<string, unknown>;
      expect(update['fromId']).toBe('target');
      expect(result.warnings).toContainEqual({ path: 'update.fromId', original: 'shape:target', coerced: 'target', reason: 'strip_prefix' });
    });

    it('strips "shape:" prefix from toId in update args', () => {
      const result = coerceDistillerArgs('update_shape', {
        intent: 'test',
        update: { shapeId: 'arr', toId: 'shape:target' },
      });
      const update = result.coerced['update'] as Record<string, unknown>;
      expect(update['toId']).toBe('target');
      expect(result.warnings).toContainEqual({ path: 'update.toId', original: 'shape:target', coerced: 'target', reason: 'strip_prefix' });
    });
  });

  describe('mixed coercions', () => {
    it('handles mixed valid and coercible fields', () => {
      const result = coerceDistillerArgs('CreateConcept', {
        intent: 'test',
        _type: 'Text',
        x: '100',
        y: 200,
        text: 'hello',
        shapeId: 'a',
        color: 'Blue',
      });
      expect(result.coercedToolName).toBe('create_concept');
      expect(result.coerced['_type']).toBe('text');
      expect(result.coerced['x']).toBe(100);
      expect(result.coerced['y']).toBe(200);  // already number, not coerced
      expect(result.coerced['text']).toBe('hello');  // content field, not coerced
      expect(result.coerced['color']).toBe('blue');

      const warningPaths = result.warnings.map(w => w.path);
      expect(warningPaths).toContain('toolName');
      expect(warningPaths).toContain('_type');
      expect(warningPaths).toContain('x');
      expect(warningPaths).toContain('color');
      // y was already a number, shapeId and text are not numeric/enum fields
      expect(warningPaths).not.toContain('y');
      expect(warningPaths).not.toContain('shapeId');
      expect(warningPaths).not.toContain('text');
    });

    it('returns empty warnings when no coercion needed', () => {
      const result = coerceDistillerArgs('create_concept', {
        intent: 'test',
        _type: 'text',
        x: 0, y: 0, shapeId: 'a',
      });
      expect(result.coercedToolName).toBe('create_concept');
      expect(result.warnings).toHaveLength(0);
    });

    it('handles nested update args', () => {
      const result = coerceDistillerArgs('UpdateShape', {
        intent: 'test',
        update: { shapeId: 'b', x: '50', color: 'Red' },
      });
      expect(result.coercedToolName).toBe('update_shape');
      const update = result.coerced['update'] as Record<string, unknown>;
      expect(update['x']).toBe(50);
      expect(update['color']).toBe('red');
      expect(update['shapeId']).toBe('b');  // content field, not coerced
      expect(result.warnings.map(w => w.path)).toContain('toolName');
      expect(result.warnings.map(w => w.path)).toContain('update.x');
      expect(result.warnings.map(w => w.path)).toContain('update.color');
    });

    it('handles delete args', () => {
      const result = coerceDistillerArgs('delete_shape', {
        intent: 'clean up',
        shapeId: 'my-shape',
      });
      expect(result.coercedToolName).toBe('delete_shape');
      expect(result.coerced['shapeId']).toBe('my-shape');
      expect(result.warnings).toHaveLength(0);
    });
  });

  // Coercion passes empty-intent data through without error — downstream Zod .min(1)
  // validation at the schema level is what rejects blank intents.  Coercion is a
  // normalization / repair layer, not a validation layer.
  it('coerces empty intent to empty string — downstream Zod schema rejects it', () => {
    const result = coerceDistillerArgs('create_concept', {
      intent: '',
      _type: 'text',
      shapeId: 'a',
    });
    expect(result.coercedToolName).toBe('create_concept');
    expect(result.coerced['intent']).toBe('');
    // Coercion is not validation — empty intent passes coercion layer
    // Downstream validateToolCall will reject this via CreateConceptActionSchema's .min(1)
  });
});
