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
    expect(props.fontSizeAdjustment).toBe(0);
    expect(props.richText).toBeDefined();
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

  it('includes arrow text in richText', () => {
    const input: FactoryArrowInput = {
      ...defaultInput,
      shapeId: 'labeled-arrow',
      text: 'Arrow label',
    };
    const output = createArrowShape(input);
    const props = (output.records['shape:labeled-arrow'] as Record<string, unknown>).props as Record<string, unknown>;
    const richText = props.richText as Record<string, unknown>;
    const content = (richText.content as Array<Record<string, unknown>>)[0]!.content as Array<Record<string, unknown>>;

    expect(content[0]!.text).toBe('Arrow label');
  });
});
