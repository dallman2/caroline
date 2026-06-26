import { describe, it, expect } from 'vitest';
import { createArrowShape } from './arrow';
import type { FactoryArrowInput } from './types';

describe('createArrowShape', () => {
  const defaultInput: FactoryArrowInput = {
    _type: 'arrow',
    shapeId: 'test-arrow',
    x1: 0,
    y1: 0,
    x2: 200,
    y2: 100,
    color: 'black',
  };

  it('creates a complete arrow shape with all required props', () => {
    const output = createArrowShape(defaultInput);
    const record = output.records['shape:test-arrow'] as Record<string, unknown>;

    expect(record).toBeDefined();
    expect(record.type).toBe('arrow');
    expect(record.typeName).toBe('shape');
    expect(record.rotation).toBe(0);
    expect(record.parentId).toBe('page:page');
    expect(record.isLocked).toBe(false);
    expect(record.opacity).toBe(1);

    const props = record.props as Record<string, unknown>;
    expect(props.color).toBe('black');
    expect(props.dash).toBe('draw');
    expect(props.size).toBe('s');
    expect(props.scale).toBe(1);
    expect(props.fill).toBe('none');
    expect(props.font).toBe('draw');
    expect(props.arrowheadStart).toBe('none');
    expect(props.arrowheadEnd).toBe('arrow');
    expect(props.start).toEqual({ x: 0, y: 0 });
    expect(props.end).toEqual({ x: 200, y: 100 });
    expect(props.bend).toBe(0);
    expect(props.labelColor).toBe('black');
    expect(props.text).toBe('');
    expect(props.kind).toBe('arc');
    expect(props.labelPosition).toBe(0.5);
    expect(props.elbowMidPoint).toBe(0.5);
  });

  it('translates coordinates into start/end relative to bounding box', () => {
    const input: FactoryArrowInput = {
      ...defaultInput,
      shapeId: 'offset-arrow',
      x1: 100,
      y1: 50,
      x2: -50,
      y2: -100,
    };
    const output = createArrowShape(input);
    const record = output.records['shape:offset-arrow'] as Record<string, unknown>;
    const props = record.props as Record<string, unknown>;

    // minX = -50, minY = -100
    expect(record.x).toBe(-50);
    expect(record.y).toBe(-100);
    expect(props.start).toEqual({ x: 150, y: 150 });
    expect(props.end).toEqual({ x: 0, y: 0 });
  });

  it('creates a binding record when fromId is provided', () => {
    const input: FactoryArrowInput = {
      ...defaultInput,
      shapeId: 'bound-start',
      fromId: 'source-shape',
      toId: null,
    };
    const output = createArrowShape(input);

    expect(output.records['shape:bound-start']).toBeDefined();

    const binding = output.records['binding:bound-start:start'] as Record<string, unknown>;
    expect(binding).toBeDefined();
    expect(binding.typeName).toBe('binding');
    expect(binding.type).toBe('arrow');
    expect(binding.fromId).toBe('shape:bound-start');
    expect(binding.toId).toBe('shape:source-shape');

    const bindingProps = binding.props as Record<string, unknown>;
    expect(bindingProps.normalizedAnchor).toEqual({ x: 0.5, y: 0.5 });
    expect(bindingProps.isExact).toBe(false);
    expect(bindingProps.isPrecise).toBe(false);
    expect(bindingProps.terminal).toBe('start');

    // No end binding
    expect(output.records['binding:bound-start:end']).toBeUndefined();
  });

  it('creates a binding record when toId is provided', () => {
    const input: FactoryArrowInput = {
      ...defaultInput,
      shapeId: 'bound-end',
      fromId: null,
      toId: 'target-shape',
    };
    const output = createArrowShape(input);

    const binding = output.records['binding:bound-end:end'] as Record<string, unknown>;
    expect(binding).toBeDefined();
    expect(binding.toId).toBe('shape:target-shape');

    const bindingProps = binding.props as Record<string, unknown>;
    expect(bindingProps.terminal).toBe('end');

    // No start binding
    expect(output.records['binding:bound-end:start']).toBeUndefined();
  });

  it('creates both binding records when both fromId and toId are set', () => {
    const input: FactoryArrowInput = {
      ...defaultInput,
      shapeId: 'both-bound',
      fromId: 'source',
      toId: 'target',
    };
    const output = createArrowShape(input);

    const startBinding = output.records['binding:both-bound:start'] as Record<string, unknown>;
    const endBinding = output.records['binding:both-bound:end'] as Record<string, unknown>;

    expect(startBinding).toBeDefined();
    expect(endBinding).toBeDefined();
    expect(startBinding.toId).toBe('shape:source');
    expect(endBinding.toId).toBe('shape:target');
  });

  it('creates no bindings when fromId and toId are null', () => {
    const input: FactoryArrowInput = {
      ...defaultInput,
      shapeId: 'no-bindings',
      fromId: null,
      toId: null,
    };
    const output = createArrowShape(input);

    expect(output.records['shape:no-bindings']).toBeDefined();
    expect(output.records['binding:no-bindings:start']).toBeUndefined();
    expect(output.records['binding:no-bindings:end']).toBeUndefined();
    expect(Object.keys(output.records)).toHaveLength(1);
  });

  it('creates no bindings when fromId and toId are not provided', () => {
    const output = createArrowShape(defaultInput);

    expect(output.records['shape:test-arrow']).toBeDefined();
    expect(output.records['binding:test-arrow:start']).toBeUndefined();
    expect(output.records['binding:test-arrow:end']).toBeUndefined();
    expect(Object.keys(output.records)).toHaveLength(1);
  });

  it('includes arrow text as string prop', () => {
    const input: FactoryArrowInput = {
      ...defaultInput,
      shapeId: 'labeled-arrow',
      text: 'Arrow label',
    };
    const output = createArrowShape(input);
    const props = (output.records['shape:labeled-arrow'] as Record<string, unknown>).props as Record<string, unknown>;

    expect(props.text).toBe('Arrow label');
  });

  describe('edge-relative anchors', () => {
    it('computes edge anchor when target shape exists in records', () => {
      const existingRecords: Record<string, any> = {
        'shape:source-shape': {
          id: 'shape:source-shape',
          typeName: 'shape',
          type: 'rectangle',
          x: 0,
          y: 0,
          props: { w: 200, h: 100 },
        },
      };
      const input: FactoryArrowInput = {
        ...defaultInput,
        shapeId: 'edge-start',
        fromId: 'source-shape',
        x1: 300,
        y1: 50,
        x2: 400,
        y2: 60,
      };

      const output = createArrowShape(input, existingRecords);
      const binding = output.records['binding:edge-start:start'] as Record<string, unknown>;
      expect(binding).toBeDefined();

      const bindingProps = binding.props as Record<string, unknown>;
      const edgeAnchor = bindingProps.normalizedAnchor as { x: number; y: number };
      // Should be on the right edge, near center vertically
      expect(edgeAnchor.x).toBeCloseTo(0.9, 1);
      expect(edgeAnchor.y).toBeCloseTo(0.5, 1);
      expect(bindingProps.isExact).toBe(true);
      expect(bindingProps.isPrecise).toBe(true);
    });

    it('falls back to center anchor when target shape not in records', () => {
      const existingRecords: Record<string, any> = {};
      const input: FactoryArrowInput = {
        ...defaultInput,
        shapeId: 'missing-target',
        fromId: 'nonexistent',
      };

      const output = createArrowShape(input, existingRecords);
      const binding = output.records['binding:missing-target:start'] as Record<string, unknown>;
      expect(binding).toBeDefined();

      const bindingProps = binding.props as Record<string, unknown>;
      expect(bindingProps.normalizedAnchor).toEqual({ x: 0.5, y: 0.5 });
      expect(bindingProps.isExact).toBe(true);
      expect(bindingProps.isPrecise).toBe(true);
    });

    it('uses center anchor when records not provided at all', () => {
      const input: FactoryArrowInput = {
        ...defaultInput,
        shapeId: 'no-records',
        fromId: 'source-shape',
      };

      const output = createArrowShape(input);
      const binding = output.records['binding:no-records:start'] as Record<string, unknown>;
      expect(binding).toBeDefined();

      const bindingProps = binding.props as Record<string, unknown>;
      expect(bindingProps.normalizedAnchor).toEqual({ x: 0.5, y: 0.5 });
      expect(bindingProps.isExact).toBe(false);
      expect(bindingProps.isPrecise).toBe(false);
    });

    it('computes anchor for toId in same way as fromId', () => {
      const existingRecords: Record<string, any> = {
        'shape:target-shape': {
          id: 'shape:target-shape',
          typeName: 'shape',
          type: 'ellipse',
          x: 500,
          y: 100,
          props: { w: 150, h: 80 },
        },
      };
      const input: FactoryArrowInput = {
        ...defaultInput,
        shapeId: 'edge-end',
        toId: 'target-shape',
      };

      const output = createArrowShape(input, existingRecords);
      const binding = output.records['binding:edge-end:end'] as Record<string, unknown>;
      expect(binding).toBeDefined();

      const bindingProps = binding.props as Record<string, unknown>;
      expect(bindingProps.isExact).toBe(true);
      expect(bindingProps.isPrecise).toBe(true);
      const toAnchor = bindingProps.normalizedAnchor as { x: number; y: number };
      // Endpoint is (200, 100) which is to the left of the target at (500, 100)
      expect(toAnchor.x).toBeCloseTo(0.1, 1);
    });
  });
});
