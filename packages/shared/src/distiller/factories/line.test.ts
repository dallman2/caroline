import { describe, it, expect } from 'vitest';
import { createLineShape } from './line';
import type { FactoryLineInput } from './types';

describe('createLineShape', () => {
  const defaultInput: FactoryLineInput = {
    _type: 'line',
    shapeId: 'test-line',
    x1: 0,
    y1: 50,
    x2: 300,
    y2: 50,
    color: 'grey',
  };

  it('creates a complete line shape with point translation', () => {
    const output = createLineShape(defaultInput);
    const record = output.records['shape:test-line'] as any;

    expect(record).toBeDefined();
    expect(record.type).toBe('line');
    expect(record.typeName).toBe('shape');
    expect(record.x).toBe(0);
    expect(record.y).toBe(50);
    expect(record.rotation).toBe(0);
    expect(record.parentId).toBe('page:page');

    const props = record.props as any;
    expect(props.color).toBe('grey');
    expect(props.dash).toBe('draw');
    expect(props.size).toBe('s');
    expect(props.scale).toBe(1);
    expect(props.spline).toBe('line');

    const points = props.points as any;
    expect(points.a1).toEqual({ id: 'a1', index: 'a1', x: 0, y: 0 });
    expect(points.a2).toEqual({ id: 'a2', index: 'a2', x: 300, y: 0 });
  });

  it('handles reversed coordinates', () => {
    const input: FactoryLineInput = {
      _type: 'line',
      shapeId: 'reversed',
      x1: 300,
      y1: 100,
      x2: 0,
      y2: 0,
    };
    const output = createLineShape(input);
    const record = output.records['shape:reversed'] as any;
    const points = record.props.points as any;

    expect(record.x).toBe(0);
    expect(record.y).toBe(0);
    expect(points.a1.x).toBe(300);
    expect(points.a1.y).toBe(100);
    expect(points.a2.x).toBe(0);
    expect(points.a2.y).toBe(0);
  });

  it('uses default color when not provided', () => {
    const input: FactoryLineInput = {
      _type: 'line',
      shapeId: 'default-line',
      x1: 0,
      y1: 0,
      x2: 100,
      y2: 0,
    };
    const output = createLineShape(input);
    const props = (output.records['shape:default-line'] as Record<string, unknown>).props as Record<string, unknown>;
    expect(props.color).toBe('black');
  });
});
