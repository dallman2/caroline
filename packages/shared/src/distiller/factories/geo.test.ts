import { describe, it, expect } from 'vitest';
import { createGeoShape } from './geo';
import type { FactoryGeoInput } from './types';

describe('createGeoShape', () => {
  const defaultInput: FactoryGeoInput = {
    _type: 'rectangle',
    shapeId: 'test-rect',
    x: 10,
    y: 20,
    w: 300,
    h: 150,
    color: 'red',
    fill: 'none',
  };

  it('creates a complete geo shape with all required tldraw props', () => {
    const output = createGeoShape(defaultInput);
    const record = output.records['shape:test-rect'] as Record<string, unknown>;

    expect(record).toBeDefined();
    expect(record.type).toBe('geo');
    expect(record.typeName).toBe('shape');
    expect(record.x).toBe(10);
    expect(record.y).toBe(20);
    expect(record.rotation).toBe(0);
    expect(record.parentId).toBe('page:page');

    const props = record.props as Record<string, unknown>;
    expect(props.geo).toBe('rectangle');
    expect(props.w).toBe(300);
    expect(props.h).toBe(150);
    expect(props.color).toBe('red');
    expect(props.fill).toBe('none');
    expect(props.dash).toBe('draw');
    expect(props.size).toBe('s');
    expect(props.scale).toBe(1);
    expect(props.font).toBe('draw');
    expect(props.align).toBe('middle');
    expect(props.verticalAlign).toBe('middle');
    expect(props.growY).toBe(0);
    expect(props.labelColor).toBe('black');
    expect(props.fontSizeAdjustment).toBe(0);
    expect(props.url).toBe('');
    expect(props.richText).toBeDefined();
  });

  it('uses defaults when w, h, color, fill are not provided', () => {
    const input: FactoryGeoInput = {
      _type: 'ellipse',
      shapeId: 'default-ellipse',
      x: 0,
      y: 0,
    };
    const output = createGeoShape(input);
    const props = (output.records['shape:default-ellipse'] as Record<string, unknown>).props as Record<string, unknown>;

    expect(props.geo).toBe('ellipse');
    expect(props.w).toBe(200);
    expect(props.h).toBe(100);
    expect(props.color).toBe('black');
    expect(props.fill).toBe('none');
  });

  it('coerces fill "background" and "tint" to "semi"', () => {
    const bgInput: FactoryGeoInput = { ...defaultInput, shapeId: 'bg', fill: 'background' };
    const tintInput: FactoryGeoInput = { ...defaultInput, shapeId: 'tint', fill: 'tint' };

    const bgProps = (createGeoShape(bgInput).records['shape:bg'] as Record<string, unknown>).props as Record<string, unknown>;
    const tintProps = (createGeoShape(tintInput).records['shape:tint'] as Record<string, unknown>).props as Record<string, unknown>;
    expect(bgProps.fill).toBe('semi');
    expect(tintProps.fill).toBe('semi');
  });

  it('passes through "solid" and "pattern" fills', () => {
    const solidInput: FactoryGeoInput = { ...defaultInput, shapeId: 'solid', fill: 'solid' };
    const patternInput: FactoryGeoInput = { ...defaultInput, shapeId: 'pattern', fill: 'pattern' };

    const solidProps = (createGeoShape(solidInput).records['shape:solid'] as Record<string, unknown>).props as Record<string, unknown>;
    const patternProps = (createGeoShape(patternInput).records['shape:pattern'] as Record<string, unknown>).props as Record<string, unknown>;
    expect(solidProps.fill).toBe('solid');
    expect(patternProps.fill).toBe('pattern');
  });

  it('maps all geo sub-types correctly', () => {
    const geoTypes = [
      'rectangle', 'ellipse', 'triangle', 'diamond', 'hexagon', 'pill', 'cloud',
      'x-box', 'check-box', 'heart', 'pentagon', 'octagon', 'star',
      'parallelogram-right', 'parallelogram-left', 'trapezoid',
      'fat-arrow-right', 'fat-arrow-left', 'fat-arrow-up', 'fat-arrow-down',
    ] as const;

    for (const geoType of geoTypes) {
      const input: FactoryGeoInput = {
        _type: geoType,
        shapeId: `geo-${geoType}`,
        x: 0,
        y: 0,
      };
      const output = createGeoShape(input);
      const record = output.records[`shape:geo-${geoType}`] as Record<string, unknown>;
      expect(record).toBeDefined();
      expect(record.type).toBe('geo');
      expect((record.props as Record<string, unknown>).geo).toBeTruthy();
    }
  });

  it('stores richText from text input', () => {
    const input: FactoryGeoInput = { ...defaultInput, shapeId: 'labeled', text: 'Geo label' };
    const output = createGeoShape(input);
    const props = (output.records['shape:labeled'] as Record<string, unknown>).props as Record<string, unknown>;
    const richText = props.richText as Record<string, unknown>;
    const content = (richText.content as Array<Record<string, unknown>>)[0]!.content as Array<Record<string, unknown>>;

    expect(content[0]!.text).toBe('Geo label');
  });

  it('stores note in meta', () => {
    const input: FactoryGeoInput = { ...defaultInput, shapeId: 'noted', note: 'geo note' };
    const output = createGeoShape(input);
    const meta = (output.records['shape:noted'] as Record<string, unknown>).meta as Record<string, unknown>;
    expect(meta.note).toBe('geo note');
  });
});
