import { describe, it, expect } from 'vitest';
import { createTLStore, defaultShapeUtils, isShape, isBinding } from 'tldraw';
import type { TLRecord } from 'tldraw';
import { createShape } from '../distiller/factories';
import { toTLRecord, fromTLRecord } from './tldraw-boundary';
import type { FactoryShapeInput } from '../distiller/factories/types';
import type { ShapeRecord } from '../schemas/automerge';

function validateTldrawRecord(record: TLRecord): void {
  const store = createTLStore({ shapeUtils: defaultShapeUtils });
  store.put([record]);
}

/** Golden-set records are shapes or bindings — both have props. */
function hasProps(r: TLRecord): r is TLRecord & { props: Record<string, unknown> } {
  return (isShape(r) || isBinding(r)) && typeof r.props === 'object' && r.props !== null;
}

function getRecord(output: { records: Record<string, ShapeRecord> }, key: string): ShapeRecord {
  const record = output.records[key];
  expect(record).toBeDefined();
  return record!;
}

describe('toTLRecord - distiller factory golden set', () => {
  it('passes tldraw validation for text shape', () => {
    const input: FactoryShapeInput = {
      _type: 'text',
      shapeId: 'test-text',
      x: 100,
      y: 200,
      text: 'Hello world',
      color: 'black',
    };
    const output = createShape(input);
    const record = toTLRecord(getRecord(output, 'shape:test-text'));
    validateTldrawRecord(record);
    if (!hasProps(record)) throw new Error('expected shape record');
    expect(record.props.labelColor).toBeUndefined();
    expect('fontSizeAdjustment' in record).toBe(false);
  });

  it('passes tldraw validation for note shape', () => {
    const input: FactoryShapeInput = {
      _type: 'note',
      shapeId: 'test-note',
      x: 100,
      y: 200,
      text: 'Note content',
      color: 'blue',
    };
    const output = createShape(input);
    const record = toTLRecord(getRecord(output, 'shape:test-note'));
    validateTldrawRecord(record);
  });

  it('passes tldraw validation for geo shape (rectangle)', () => {
    const input: FactoryShapeInput = {
      _type: 'rectangle',
      shapeId: 'test-geo',
      x: 100,
      y: 200,
      w: 200,
      h: 100,
      text: 'Geo shape',
      color: 'green',
    };
    const output = createShape(input);
    const record = toTLRecord(getRecord(output, 'shape:test-geo'));
    if (!hasProps(record)) throw new Error('expected geo shape');
    expect('fontSizeAdjustment' in record.props).toBe(false);
    validateTldrawRecord(record);
  });

  it('passes tldraw validation for geo shape (ellipse)', () => {
    const input: FactoryShapeInput = {
      _type: 'ellipse',
      shapeId: 'test-ellipse',
      x: 100,
      y: 200,
      w: 150,
      h: 150,
      text: 'Ellipse shape',
      color: 'red',
    };
    const output = createShape(input);
    const record = toTLRecord(getRecord(output, 'shape:test-ellipse'));
    validateTldrawRecord(record);
  });

  it('passes tldraw validation for geo shape (star)', () => {
    const input: FactoryShapeInput = {
      _type: 'star',
      shapeId: 'test-star',
      x: 100,
      y: 200,
      w: 120,
      h: 120,
      text: 'Star shape',
      color: 'violet',
      fill: 'solid',
    };
    const output = createShape(input);
    const record = toTLRecord(getRecord(output, 'shape:test-star'));
    validateTldrawRecord(record);
  });

  it('passes tldraw validation for arrow shape', () => {
    const input: FactoryShapeInput = {
      _type: 'arrow',
      shapeId: 'test-arrow',
      x1: 0,
      y1: 0,
      x2: 200,
      y2: 100,
      text: 'Arrow text',
      color: 'black',
    };
    const output = createShape(input);
    const record = toTLRecord(getRecord(output, 'shape:test-arrow'));
    if (!hasProps(record)) throw new Error('expected arrow shape');
    const props = record.props;
    expect(props.richText).toBeUndefined();
    expect(props.fontSizeAdjustment).toBeUndefined();
    expect(props.kind).toBe('arc');
    expect(props.text).toBe('Arrow text');
    expect(props.labelPosition).toBe(0.5);
    expect(props.elbowMidPoint).toBe(0.5);
    validateTldrawRecord(record);
  });

  it('passes tldraw validation for line shape', () => {
    const input: FactoryShapeInput = {
      _type: 'line',
      shapeId: 'test-line',
      x1: 0,
      y1: 0,
      x2: 200,
      y2: 150,
      color: 'black',
    };
    const output = createShape(input);
    const record = toTLRecord(getRecord(output, 'shape:test-line'));
    validateTldrawRecord(record);
  });

  it('passes tldraw validation for frame shape', () => {
    const input: FactoryShapeInput = {
      _type: 'frame',
      shapeId: 'test-frame',
      x: 100,
      y: 200,
      w: 300,
      h: 200,
      name: 'My Frame',
      color: 'black',
    };
    const output = createShape(input);
    const record = toTLRecord(getRecord(output, 'shape:test-frame'));
    validateTldrawRecord(record);
  });

  it('passes tldraw validation for arrow binding records', () => {
    const geoInput: FactoryShapeInput = {
      _type: 'rectangle',
      shapeId: 'geo-for-arrow',
      x: 100,
      y: 100,
      w: 200,
      h: 100,
    };
    const arrowInput: FactoryShapeInput = {
      _type: 'arrow',
      shapeId: 'bound-arrow',
      x1: 50,
      y1: 50,
      x2: 300,
      y2: 150,
      fromId: 'geo-for-arrow',
      toId: 'geo-for-arrow',
    };
    const geoOutput = createShape(geoInput);
    const records: Record<string, ShapeRecord> = {};
    for (const [id, rec] of Object.entries(geoOutput.records)) {
      records[id] = rec;
    }
    const arrowOutput = createShape(arrowInput, records);

    const bindingStart = toTLRecord(getRecord(arrowOutput, 'binding:bound-arrow:start'));
    const bindingEnd = toTLRecord(getRecord(arrowOutput, 'binding:bound-arrow:end'));

    if (!hasProps(bindingStart) || !hasProps(bindingEnd)) throw new Error('expected binding records');
    expect(bindingStart.props.snap).toBe('none');
    expect(bindingEnd.props.snap).toBe('none');

    validateTldrawRecord(bindingStart);
    validateTldrawRecord(bindingEnd);
  });

  it('sets snap default on binding records missing snap', () => {
    const bindingWithoutSnap = {
      id: 'binding:test:start',
      typeName: 'binding',
      type: 'arrow',
      fromId: 'shape:source',
      toId: 'shape:target',
      props: {
        normalizedAnchor: { x: 0.5, y: 0.5 },
        isExact: false,
        isPrecise: false,
        terminal: 'start',
      },
      meta: {},
    } as ShapeRecord;

    const result = toTLRecord(bindingWithoutSnap);
    if (!hasProps(result)) throw new Error('expected binding record');
    expect(result.props.snap).toBe('none');
    validateTldrawRecord(result);
  });
});

describe('fromTLRecord', () => {
  it('round-trips factory output through the boundary', () => {
    const input: FactoryShapeInput = {
      _type: 'text',
      shapeId: 'round-trip',
      x: 100,
      y: 200,
      text: 'Round trip test',
      color: 'black',
    };
    const factoryOutput = createShape(input);
    const original = getRecord(factoryOutput, 'shape:round-trip');

    const asTldraw = toTLRecord(original);
    validateTldrawRecord(asTldraw);

    const back = fromTLRecord(asTldraw);
    expect(back.id).toBe('shape:round-trip');
    expect(back.type).toBe('text');
    expect(back.x).toBe(100);
    expect(back.y).toBe(200);
  });
});
