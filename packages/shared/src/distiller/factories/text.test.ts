import { describe, it, expect } from 'vitest';
import { createTextShape } from './text';
import type { FactoryTextInput } from './types';

describe('createTextShape', () => {
  const defaultInput: FactoryTextInput = {
    _type: 'text',
    shapeId: 'test-text',
    x: 100,
    y: 200,
    text: 'Hello World',
  };

  it('creates a complete text shape with all required tldraw props', () => {
    const output = createTextShape(defaultInput);
    const record = output.records['shape:test-text'] as Record<string, unknown>;

    expect(record).toBeDefined();
    expect(record.type).toBe('text');
    expect(record.typeName).toBe('shape');
    expect(record.x).toBe(100);
    expect(record.y).toBe(200);
    expect(record.rotation).toBe(0);
    expect(record.index).toBe('a1');
    expect(record.parentId).toBe('page:page');
    expect(record.isLocked).toBe(false);
    expect(record.opacity).toBe(1);

    const props = record.props as Record<string, unknown>;
    expect(props.text).toBe('Hello World');
    expect(props.color).toBe('black');
    expect(props.font).toBe('draw');
    expect(props.autoSize).toBe(true);
    expect(props.scale).toBe(1);
    expect(props.size).toBe('s');
    expect(props.w).toBe(200);

    const meta = record.meta as Record<string, unknown>;
    expect(meta.note).toBe('');
  });

  it('fills defaults for missing optional fields', () => {
    const input: FactoryTextInput = {
      _type: 'text',
      shapeId: 'minimal',
      x: 0,
      y: 0,
      text: 'minimal',
    };
    const output = createTextShape(input);
    const record = output.records['shape:minimal'] as Record<string, unknown>;
    const props = record.props as Record<string, unknown>;

    expect(props.color).toBe('black');
    expect((record.meta as Record<string, unknown>).note).toBe('');
    expect(props.autoSize).toBe(true);
  });

  it('maps anchor to textAlign', () => {
    const leftInput: FactoryTextInput = { ...defaultInput, shapeId: 'left', anchor: 'top-left' };
    const centerInput: FactoryTextInput = { ...defaultInput, shapeId: 'center', anchor: 'center' };
    const rightInput: FactoryTextInput = { ...defaultInput, shapeId: 'right', anchor: 'top-right' };

    const leftProps = (createTextShape(leftInput).records['shape:left'] as Record<string, unknown>).props as Record<string, unknown>;
    const centerProps = (createTextShape(centerInput).records['shape:center'] as Record<string, unknown>).props as Record<string, unknown>;
    const rightProps = (createTextShape(rightInput).records['shape:right'] as Record<string, unknown>).props as Record<string, unknown>;

    expect(leftProps.textAlign).toBe('start');
    expect(centerProps.textAlign).toBe('middle');
    expect(rightProps.textAlign).toBe('end');
  });

  it('disables autoSize when maxWidth is provided', () => {
    const input: FactoryTextInput = { ...defaultInput, shapeId: 'wrapped', maxWidth: 400 };
    const output = createTextShape(input);
    const record = output.records['shape:wrapped'] as Record<string, unknown>;
    const props = record.props as Record<string, unknown>;

    expect(props.autoSize).toBe(false);
    expect(props.w).toBe(400);
  });

  it('stores note in meta', () => {
    const input: FactoryTextInput = { ...defaultInput, shapeId: 'noted', note: 'internal metadata' };
    const output = createTextShape(input);
    const record = output.records['shape:noted'] as Record<string, unknown>;

    expect((record.meta as Record<string, unknown>).note).toBe('internal metadata');
  });
});
