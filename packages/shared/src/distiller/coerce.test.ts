import { describe, it, expect } from 'vitest';
import { coerceDistillerArgs } from './coerce';

describe('coerceDistillerArgs', () => {
  describe('tool name normalization', () => {
    it('lowercases tool name', () => {
      const result = coerceDistillerArgs('CreateShape', { intent: 'test', shape: { _type: 'text', x: 0, y: 0, shapeId: 'a' } });
      expect(result.coercedToolName).toBe('create_shape');
      expect(result.warnings).toContainEqual({ path: 'toolName', original: 'CreateShape', coerced: 'create_shape', reason: 'case_normalization' });
    });

    it('normalizes hyphenated tool name', () => {
      const result = coerceDistillerArgs('create-shape', { intent: 'test', shape: { _type: 'text', x: 0, y: 0, shapeId: 'a' } });
      expect(result.coercedToolName).toBe('create_shape');
      expect(result.warnings).toContainEqual({ path: 'toolName', original: 'create-shape', coerced: 'create_shape', reason: 'case_normalization' });
    });

    it('normalizes tool name with no separator', () => {
      const result = coerceDistillerArgs('createshape', { intent: 'test', shape: { _type: 'text', x: 0, y: 0, shapeId: 'a' } });
      expect(result.coercedToolName).toBe('create_shape');
      expect(result.warnings).toContainEqual({ path: 'toolName', original: 'createshape', coerced: 'create_shape', reason: 'case_normalization' });
    });

    it('normalizes tool name with spaces', () => {
      const result = coerceDistillerArgs('Create Shape', { intent: 'test', shape: { _type: 'text', x: 0, y: 0, shapeId: 'a' } });
      expect(result.coercedToolName).toBe('create_shape');
      expect(result.warnings).toContainEqual({ path: 'toolName', original: 'Create Shape', coerced: 'create_shape', reason: 'case_normalization' });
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
      const result = coerceDistillerArgs('create_shape', { intent: 'test', shape: { _type: 'text', x: 0, y: 0, shapeId: 'a' } });
      expect(result.coercedToolName).toBe('create_shape');
      const toolNameWarnings = result.warnings.filter(w => w.path === 'toolName');
      expect(toolNameWarnings).toHaveLength(0);
    });
  });

  describe('enum field casing normalization', () => {
    it('lowercases _type literal', () => {
      const result = coerceDistillerArgs('create_shape', {
        intent: 'test',
        shape: { _type: 'Text', x: 0, y: 0, shapeId: 'a' },
      });
      expect(result.coerced).toMatchObject({
        intent: 'test',
        shape: { _type: 'text', x: 0, y: 0, shapeId: 'a' },
      });
      expect(result.warnings).toContainEqual({ path: 'shape._type', original: 'Text', coerced: 'text', reason: 'case_normalization' });
    });

    it('lowercases _type for geo shapes', () => {
      const result = coerceDistillerArgs('create_shape', {
        intent: 'test',
        shape: { _type: 'Rectangle', x: 0, y: 0, shapeId: 'a' },
      });
      const shape = result.coerced['shape'] as Record<string, unknown>;
      expect(shape['_type']).toBe('rectangle');
      expect(result.warnings).toContainEqual({ path: 'shape._type', original: 'Rectangle', coerced: 'rectangle', reason: 'case_normalization' });
    });

    it('lowercases color enum', () => {
      const result = coerceDistillerArgs('create_shape', {
        intent: 'test',
        shape: { _type: 'text', x: 0, y: 0, shapeId: 'a', color: 'Light-Red' },
      });
      const shape = result.coerced['shape'] as Record<string, unknown>;
      expect(shape['color']).toBe('light-red');
      expect(result.warnings).toContainEqual({ path: 'shape.color', original: 'Light-Red', coerced: 'light-red', reason: 'case_normalization' });
    });

    it('lowercases anchor enum', () => {
      const result = coerceDistillerArgs('create_shape', {
        intent: 'test',
        shape: { _type: 'text', x: 0, y: 0, shapeId: 'a', anchor: 'Top-Left' },
      });
      const shape = result.coerced['shape'] as Record<string, unknown>;
      expect(shape['anchor']).toBe('top-left');
      expect(result.warnings).toContainEqual({ path: 'shape.anchor', original: 'Top-Left', coerced: 'top-left', reason: 'case_normalization' });
    });

    it('lowercases fill enum', () => {
      const result = coerceDistillerArgs('create_shape', {
        intent: 'test',
        shape: { _type: 'rectangle', x: 0, y: 0, shapeId: 'a', fill: 'Solid' },
      });
      const shape = result.coerced['shape'] as Record<string, unknown>;
      expect(shape['fill']).toBe('solid');
      expect(result.warnings).toContainEqual({ path: 'shape.fill', original: 'Solid', coerced: 'solid', reason: 'case_normalization' });
    });

    it('lowercases already correct enum (no warning)', () => {
      const result = coerceDistillerArgs('create_shape', {
        intent: 'test',
        shape: { _type: 'text', x: 0, y: 0, shapeId: 'a', color: 'light-blue' },
      });
      const colorWarnings = result.warnings.filter(w => w.path === 'shape.color');
      expect(colorWarnings).toHaveLength(0);
    });
  });

  describe('string to number coercion', () => {
    it('coerces string x to number', () => {
      const result = coerceDistillerArgs('create_shape', {
        intent: 'test',
        shape: { _type: 'text', x: '150', y: 0, shapeId: 'a' },
      });
      const shape = result.coerced['shape'] as Record<string, unknown>;
      expect(shape['x']).toBe(150);
      expect(result.warnings).toContainEqual({ path: 'shape.x', original: '150', coerced: 150, reason: 'string_to_number' });
    });

    it('coerces string y to number', () => {
      const result = coerceDistillerArgs('create_shape', {
        intent: 'test',
        shape: { _type: 'text', x: 0, y: '100.5', shapeId: 'a' },
      });
      const shape = result.coerced['shape'] as Record<string, unknown>;
      expect(shape['y']).toBe(100.5);
      expect(result.warnings).toContainEqual({ path: 'shape.y', original: '100.5', coerced: 100.5, reason: 'string_to_number' });
    });

    it('coerces string w to number', () => {
      const result = coerceDistillerArgs('create_shape', {
        intent: 'test',
        shape: { _type: 'rectangle', x: 0, y: 0, shapeId: 'a', w: '200' },
      });
      const shape = result.coerced['shape'] as Record<string, unknown>;
      expect(shape['w']).toBe(200);
    });

    it('coerces string h to number', () => {
      const result = coerceDistillerArgs('create_shape', {
        intent: 'test',
        shape: { _type: 'rectangle', x: 0, y: 0, shapeId: 'a', h: '150' },
      });
      const shape = result.coerced['shape'] as Record<string, unknown>;
      expect(shape['h']).toBe(150);
    });

    it('coerces negative number string', () => {
      const result = coerceDistillerArgs('create_shape', {
        intent: 'test',
        shape: { _type: 'text', x: '-50', y: 0, shapeId: 'a' },
      });
      const shape = result.coerced['shape'] as Record<string, unknown>;
      expect(shape['x']).toBe(-50);
    });

    it('leaves non-numeric string unchanged', () => {
      const result = coerceDistillerArgs('create_shape', {
        intent: 'test',
        shape: { _type: 'text', x: 'abc' as unknown as number, y: 0, shapeId: 'a' },
      });
      const shape = result.coerced['shape'] as Record<string, unknown>;
      expect(shape['x']).toBe('abc');
      expect(result.warnings.filter(w => w.path === 'shape.x')).toHaveLength(0);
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
      const result = coerceDistillerArgs('create_shape', {
        intent: 'test',
        shape: { _type: 'text', x: 0, y: 0, shapeId: 'a', fontSize: '16' },
      });
      const shape = result.coerced['shape'] as Record<string, unknown>;
      expect(shape['fontSize']).toBe(16);
      expect(result.warnings).toContainEqual({ path: 'shape.fontSize', original: '16', coerced: 16, reason: 'string_to_number' });
    });
  });

  describe('string null to null coercion', () => {
    it('coerces string "null" to null for fromId', () => {
      const result = coerceDistillerArgs('create_shape', {
        intent: 'test',
        shape: { _type: 'arrow', shapeId: 'a', fromId: 'null', toId: 'null' },
      });
      const shape = result.coerced['shape'] as Record<string, unknown>;
      expect(shape['fromId']).toBe(null);
      expect(shape['toId']).toBe(null);
      expect(result.warnings).toContainEqual({ path: 'shape.fromId', original: 'null', coerced: null, reason: 'null_string' });
      expect(result.warnings).toContainEqual({ path: 'shape.toId', original: 'null', coerced: null, reason: 'null_string' });
    });

    it('coerces string "null" to null for maxWidth', () => {
      const result = coerceDistillerArgs('create_shape', {
        intent: 'test',
        shape: { _type: 'text', x: 0, y: 0, shapeId: 'a', maxWidth: 'null' },
      });
      const shape = result.coerced['shape'] as Record<string, unknown>;
      expect(shape['maxWidth']).toBe(null);
    });

    it('leaves non-null strings for nullable fields unchanged', () => {
      const result = coerceDistillerArgs('create_shape', {
        intent: 'test',
        shape: { _type: 'arrow', shapeId: 'a', fromId: 'shape:b' },
      });
      const shape = result.coerced['shape'] as Record<string, unknown>;
      expect(shape['fromId']).toBe('shape:b');
      expect(result.warnings).toHaveLength(0);
    });
  });

  describe('mixed coercions', () => {
    it('handles mixed valid and coercible fields', () => {
      const result = coerceDistillerArgs('CreateShape', {
        intent: 'test',
        shape: { _type: 'Text', x: '100', y: 200, text: 'hello', shapeId: 'a', color: 'Blue' },
      });
      expect(result.coercedToolName).toBe('create_shape');
      const shape = result.coerced['shape'] as Record<string, unknown>;
      expect(shape['_type']).toBe('text');
      expect(shape['x']).toBe(100);
      expect(shape['y']).toBe(200);  // already number, not coerced
      expect(shape['text']).toBe('hello');  // content field, not coerced
      expect(shape['color']).toBe('blue');

      const warningPaths = result.warnings.map(w => w.path);
      expect(warningPaths).toContain('toolName');
      expect(warningPaths).toContain('shape._type');
      expect(warningPaths).toContain('shape.x');
      expect(warningPaths).toContain('shape.color');
      // y was already a number, shapeId and text are not numeric/enum fields
      expect(warningPaths).not.toContain('shape.y');
      expect(warningPaths).not.toContain('shape.shapeId');
      expect(warningPaths).not.toContain('shape.text');
    });

    it('returns empty warnings when no coercion needed', () => {
      const result = coerceDistillerArgs('create_shape', {
        intent: 'test',
        shape: { _type: 'text', x: 0, y: 0, shapeId: 'a' },
      });
      expect(result.coercedToolName).toBe('create_shape');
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
});
