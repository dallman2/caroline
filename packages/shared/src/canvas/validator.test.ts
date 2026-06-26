import { describe, it, expect } from 'vitest';
import { validateBridgeState, repairShape } from './validator';
import type { ValidationError } from './validator';

interface TestShape {
  id: string;
  type: string;
  x?: number;
  y?: number;
  rotation?: number;
  parentId?: string;
  props?: Record<string, unknown>;
  [key: string]: unknown;
}

function makeShape(overrides: Partial<TestShape> = {}): TestShape {
  return {
    id: overrides.id ?? 'shape:1',
    type: overrides.type ?? 'note',
    typeName: 'shape',
    x: overrides.x ?? 100,
    y: overrides.y ?? 100,
    rotation: overrides.rotation ?? 0,
    parentId: overrides.parentId ?? 'page:page',
    index: 'a1',
    isLocked: false,
    opacity: 1,
    props: {
      labelColor: 'black',
      richText: { type: 'doc', content: [] },
      url: '',
      w: 200,
      h: 160,
      fontSizeAdjustment: 0,
      ...overrides.props,
    },
  };
}

describe('validateBridgeState', () => {
  it('returns valid for empty shape set', () => {
    const result = validateBridgeState({});
    expect(result.valid).toBe(true);
    expect(result.errors).toHaveLength(0);
  });

  it('returns valid for well-formed shape set', () => {
    const records = {
      'shape:1': makeShape({ id: 'shape:1', type: 'note' }),
      'shape:2': makeShape({ id: 'shape:2', type: 'geo' }),
    };
    const result = validateBridgeState(records);
    expect(result.valid).toBe(true);
    expect(result.errors).toHaveLength(0);
  });

  it('detects duplicate IDs', () => {
    const records = {
      'shape:1': makeShape({ id: 'shape:1' }),
      'shape:2': makeShape({ id: 'shape:1' }),
    };
    const result = validateBridgeState(records);
    expect(result.errors.some((e) => e.code === 'DUPLICATE_ID')).toBe(true);
  });

  it('detects NaN coordinates', () => {
    const records = {
      'shape:1': makeShape({ id: 'shape:1', x: NaN, y: NaN }),
    };
    const result = validateBridgeState(records);
    expect(result.errors.some((e) => e.code === 'NAN_COORDS')).toBe(true);
  });

  it('detects negative width/height', () => {
    const records = {
      'shape:1': makeShape({ id: 'shape:1', props: { w: -100, h: -50 } }),
    };
    const result = validateBridgeState(records);
    expect(result.errors.some((e) => e.code === 'NEGATIVE_WIDTH')).toBe(true);
    expect(result.errors.some((e) => e.code === 'NEGATIVE_HEIGHT')).toBe(true);
  });

  it('warns about missing labelColor on note', () => {
    const records = {
      'shape:1': makeShape({ id: 'shape:1', type: 'note', props: { labelColor: undefined, richText: undefined, url: undefined, w: 200, h: 160 } as Record<string, unknown> }),
    };
    const result = validateBridgeState(records);
    expect(result.warnings.some((w) => w.code === 'MISSING_LABEL_COLOR')).toBe(true);
  });

  it('warns about missing richText on geo', () => {
    const records = {
      'shape:1': makeShape({ id: 'shape:1', type: 'geo', props: { labelColor: undefined, richText: undefined, url: undefined, w: 200, h: 100 } as Record<string, unknown> }),
    };
    const result = validateBridgeState(records);
    expect(result.warnings.some((w) => w.code === 'MISSING_RICH_TEXT')).toBe(true);
  });

  it('detects orphaned arrow bindings', () => {
    const records = {
      'shape:1': makeShape({
        id: 'shape:1',
        type: 'arrow',
        props: { startType: 'binding', startBoundShapeId: undefined as unknown as string },
      }),
    };
    const result = validateBridgeState(records);
    expect(result.errors.some((e) => e.code === 'ORPHANED_BINDING_START')).toBe(true);
  });

  it('detects orphaned end binding', () => {
    const records = {
      'shape:1': makeShape({
        id: 'shape:1',
        type: 'arrow',
        props: { endType: 'binding', endBoundShapeId: undefined as unknown as string },
      }),
    };
    const result = validateBridgeState(records);
    expect(result.errors.some((e) => e.code === 'ORPHANED_BINDING_END')).toBe(true);
  });

  it('accepts valid arrow with both bindings present', () => {
    const records = {
      'shape:arrow1': makeShape({
        id: 'shape:arrow1',
        type: 'arrow',
        props: {
          startType: 'binding',
          startBoundShapeId: 'shape:A',
          endType: 'binding',
          endBoundShapeId: 'shape:B',
        },
      }),
    };
    const result = validateBridgeState(records);
    expect(result.valid).toBe(true);
    expect(result.errors).toHaveLength(0);
  });

  it('accepts valid arrow with no bindings (plain arrow)', () => {
    const records = {
      'shape:arrow1': makeShape({
        id: 'shape:arrow1',
        type: 'arrow',
        props: { startType: 'none', endType: 'none' },
      }),
    };
    const result = validateBridgeState(records);
    expect(result.valid).toBe(true);
    expect(result.errors).toHaveLength(0);
  });

  it('detects unknown shape types', () => {
    const records = {
      'shape:1': makeShape({ id: 'shape:1', type: 'unknown_type' }),
    };
    const result = validateBridgeState(records);
    expect(result.errors.some((e) => e.code === 'INVALID_TYPE')).toBe(true);
  });

  it('detects missing type', () => {
    const shape = makeShape({ id: 'shape:1' });
    delete (shape as Record<string, unknown>).type;
    const records = { 'shape:1': shape };
    const result = validateBridgeState(records);
    expect(result.errors.some((e) => e.code === 'MISSING_TYPE')).toBe(true);
  });

  it('returns all violations, not just first', () => {
    const records = {
      'shape:1': makeShape({ id: 'shape:1', x: NaN, y: NaN, type: 'note', props: { w: -10 } }),
      'shape:2': makeShape({ id: 'shape:2' }),
      'shape:3': makeShape({ id: 'shape:2' }),
    };
    const result = validateBridgeState(records);
    expect(result.errors.length).toBeGreaterThanOrEqual(3);
  });

  it('silently skips document:document and page:page internal records', () => {
    const records: Record<string, TestShape> = {
      'document:document': { id: 'document:document', typeName: 'document' } as unknown as TestShape,
      'page:page': { id: 'page:page', typeName: 'page' } as unknown as TestShape,
      'shape:1': makeShape({ id: 'shape:1', type: 'arrow', props: { url: 'https://example.com', startType: 'none', endType: 'none' } }),
    };
    const result = validateBridgeState(records);
    expect(result.valid).toBe(true);
    expect(result.errors).toHaveLength(0);
    expect(result.warnings).toHaveLength(0);
  });

  it('warns about missing richText on text shape', () => {
    const records = {
      'shape:1': makeShape({ id: 'shape:1', type: 'text', props: { richText: undefined, w: 200, h: 60 } as Record<string, unknown> }),
    };
    const result = validateBridgeState(records);
    expect(result.warnings.some((w) => w.code === 'MISSING_RICH_TEXT')).toBe(true);
  });
});

describe('repairShape', () => {
  function makeError(code: string): ValidationError {
    return { shapeId: 'shape:1', code, message: `Test error: ${code}` };
  }

  it('repairs negative width', () => {
    const shape = makeShape({ props: { w: -100 } });
    const repaired = repairShape(shape, makeError('NEGATIVE_WIDTH')) as TestShape;
    expect(repaired).not.toBeNull();
    expect((repaired?.props as Record<string, unknown>).w).toBe(100);
  });

  it('repairs negative height', () => {
    const shape = makeShape({ props: { h: -50 } });
    const repaired = repairShape(shape, makeError('NEGATIVE_HEIGHT')) as TestShape;
    expect((repaired?.props as Record<string, unknown>).h).toBe(50);
  });

  it('repairs NaN coordinates to 0', () => {
    const shape = makeShape({ x: NaN, y: NaN });
    const repaired = repairShape(shape, makeError('NAN_COORDS')) as TestShape;
    expect(repaired.x).toBe(0);
    expect(repaired.y).toBe(0);
  });

  it('repairs missing labelColor', () => {
    const shape = makeShape({ props: {} });
    const repaired = repairShape(shape, makeError('MISSING_LABEL_COLOR')) as TestShape;
    expect((repaired.props as Record<string, unknown>).labelColor).toBe('black');
  });

  it('generates richText from text prop', () => {
    const shape = makeShape({ props: { text: 'Hello' } });
    const repaired = repairShape(shape, makeError('MISSING_RICH_TEXT')) as TestShape;
    const rt = (repaired.props as Record<string, unknown>).richText as Record<string, unknown>;
    expect(rt.type).toBe('doc');
  });

  it('replaces missing url with empty string', () => {
    const shape = makeShape({ props: {} });
    const repaired = repairShape(shape, makeError('MISSING_URL')) as TestShape;
    expect((repaired.props as Record<string, unknown>).url).toBe('');
  });

  it('strips orphaned arrow bindings', () => {
    const shape = makeShape({
      type: 'arrow',
      props: { startType: 'binding', startBoundShapeId: undefined },
    });
    const repaired = repairShape(shape, makeError('ORPHANED_BINDING_START')) as TestShape;
    expect((repaired.props as Record<string, unknown>).startType).toBeUndefined();
  });

  it('returns null for irreparable errors', () => {
    const shape = makeShape();
    expect(repairShape(shape, makeError('DUPLICATE_ID'))).toBeNull();
    expect(repairShape(shape, makeError('MISSING_TYPE'))).toBeNull();
  });
});
