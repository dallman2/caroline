import { describe, it, expect } from 'vitest';
import { createFrameShape } from './frame';
import type { FactoryFrameInput } from './types';

describe('createFrameShape', () => {
  const defaultInput: FactoryFrameInput = {
    _type: 'frame',
    shapeId: 'test-frame',
    x: 50,
    y: 60,
    w: 500,
    h: 400,
    name: 'My Frame',
    color: 'blue',
    note: 'frame note',
  };

  it('creates a complete frame shape with all required tldraw props', () => {
    const output = createFrameShape(defaultInput);
    const record = output.records['shape:test-frame'] as Record<string, unknown>;

    expect(record).toBeDefined();
    expect(record.id).toBe('shape:test-frame');
    expect(record.type).toBe('frame');
    expect(record.typeName).toBe('shape');
    expect(record.x).toBe(50);
    expect(record.y).toBe(60);
    expect(record.rotation).toBe(0);
    expect(record.index).toBe('a1');
    expect(record.parentId).toBe('page:page');
    expect(record.isLocked).toBe(false);
    expect(record.opacity).toBe(1);

    const props = record.props as Record<string, unknown>;
    expect(props.name).toBe('My Frame');
    expect(props.w).toBe(500);
    expect(props.h).toBe(400);
    expect(props.color).toBe('blue');
  });

  it('uses defaults when w, h, name, color not provided', () => {
    const input: FactoryFrameInput = {
      _type: 'frame',
      shapeId: 'default-frame',
      x: 0,
      y: 0,
    };
    const output = createFrameShape(input);
    const record = output.records['shape:default-frame'] as Record<string, unknown>;
    const props = record.props as Record<string, unknown>;

    expect(props.name).toBe('');
    expect(props.w).toBe(200);
    expect(props.h).toBe(100);
    expect(props.color).toBe('black');
  });

  it('stores note in meta', () => {
    const input: FactoryFrameInput = {
      ...defaultInput,
      shapeId: 'noted-frame',
    };
    const output = createFrameShape(input);
    const meta = (output.records['shape:noted-frame'] as Record<string, unknown>).meta as Record<string, unknown>;
    expect(meta.note).toBe('frame note');
  });

  it('sets name in props', () => {
    const input: FactoryFrameInput = {
      _type: 'frame',
      shapeId: 'named-frame',
      x: 0,
      y: 0,
      name: 'Section A',
    };
    const output = createFrameShape(input);
    const props = (output.records['shape:named-frame'] as Record<string, unknown>).props as Record<string, unknown>;
    expect(props.name).toBe('Section A');
  });
});
