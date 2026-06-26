import { describe, it, expect } from 'vitest';
import { createTLStore, defaultShapeUtils, isShape, isBinding } from 'tldraw';
import type { TLRecord } from 'tldraw';
import { createShape } from '../distiller/factories';
import { applyToolCall } from '../distiller';
import { toTLRecord, fromTLRecord } from './tldraw-boundary';
import { validateBridgeState } from './validator';
import type { FactoryShapeInput } from '../distiller/factories/types';
import type { ShapeRecord, WhiteboardDoc } from '../schemas/automerge';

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

// ── Seam 6: Web Store → tldraw (applyToolCall → validateBridgeState → toTLRecord → real validator) ──

function makeDoc(): WhiteboardDoc {
  return { records: {}, meta: { lobbyId: 'seam6', createdAt: '', updatedAt: '' } };
}

function allShapes(doc: WhiteboardDoc): ShapeRecord[] {
  return Object.values(doc.records);
}

function shapeRecords(doc: WhiteboardDoc): Record<string, ShapeRecord> {
  const result: Record<string, ShapeRecord> = {};
  for (const [key, value] of Object.entries(doc.records)) {
    // Exclude binding records — they are not shapes and bridge-validator
    // correctly rejects them (missing x/y). Bound arrows are validated
    // through toTLRecord + the tldraw validator separately.
    if (value.typeName !== 'binding') {
      result[key] = value;
    }
  }
  return result;
}

describe('Seam 6: applyToolCall → validateBridgeState → toTLRecord → tldraw validator', () => {
  it('text shape via create_concept passes the tldraw validator', () => {
    const doc = makeDoc();
    applyToolCall(doc, 'create_concept', {
      intent: 'Seam 6 text',
      _type: 'text',
      shapeId: 'seam6-text',
      text: 'Validated via applyToolCall + tldraw ObjectValidator',
      x: 100, y: 200,
      color: 'black',
    });

    const v = validateBridgeState(doc.records);
    expect(v.valid).toBe(true);
    expect(v.errors).toHaveLength(0);

    for (const shape of allShapes(doc)) {
      const tl = toTLRecord(shape);
      validateTldrawRecord(tl);
    }
  });

  it('note shape via create_concept passes the tldraw validator', () => {
    const doc = makeDoc();
    applyToolCall(doc, 'create_concept', {
      intent: 'Seam 6 note',
      _type: 'note',
      shapeId: 'seam6-note',
      text: 'Note with color and props',
      x: 50, y: 50,
      color: 'blue',
      note: 'Optional note',
    });

    const v = validateBridgeState(doc.records);
    expect(v.valid).toBe(true);

    for (const shape of allShapes(doc)) {
      const tl = toTLRecord(shape);
      validateTldrawRecord(tl);
    }
  });

  it('geo shape (rectangle) via create_concept passes the tldraw validator', () => {
    const doc = makeDoc();
    applyToolCall(doc, 'create_concept', {
      intent: 'Seam 6 rectangle',
      _type: 'rectangle',
      shapeId: 'seam6-rect',
      text: 'Rectangle',
      x: 100, y: 100, w: 200, h: 100,
      color: 'green',
    });

    const v = validateBridgeState(doc.records);
    expect(v.valid).toBe(true);

    for (const shape of allShapes(doc)) {
      const tl = toTLRecord(shape);
      validateTldrawRecord(tl);
    }
  });

  it('geo shape (ellipse) via create_concept passes the tldraw validator', () => {
    const doc = makeDoc();
    applyToolCall(doc, 'create_concept', {
      intent: 'Seam 6 ellipse',
      _type: 'ellipse',
      shapeId: 'seam6-ellipse',
      text: 'Ellipse',
      x: 200, y: 200, w: 150, h: 150,
      color: 'red',
      fill: 'solid',
    });

    const v = validateBridgeState(doc.records);
    expect(v.valid).toBe(true);

    for (const shape of allShapes(doc)) {
      const tl = toTLRecord(shape);
      validateTldrawRecord(tl);
    }
  });

  it('geo shape (star) via create_concept passes the tldraw validator', () => {
    const doc = makeDoc();
    applyToolCall(doc, 'create_concept', {
      intent: 'Seam 6 star',
      _type: 'star',
      shapeId: 'seam6-star',
      text: 'Star',
      x: 300, y: 100, w: 120, h: 120,
      color: 'violet',
      fill: 'solid',
    });

    const v = validateBridgeState(doc.records);
    expect(v.valid).toBe(true);

    for (const shape of allShapes(doc)) {
      const tl = toTLRecord(shape);
      validateTldrawRecord(tl);
    }
  });

  it('arrow with bindings via create_concept passes the tldraw validator', () => {
    const doc = makeDoc();

    // Create two shapes for the arrow to bind to
    applyToolCall(doc, 'create_concept', {
      intent: 'Source box',
      _type: 'rectangle',
      shapeId: 'seam6-src',
      x: 100, y: 100, w: 150, h: 100,
    });
    applyToolCall(doc, 'create_concept', {
      intent: 'Target box',
      _type: 'rectangle',
      shapeId: 'seam6-tgt',
      x: 400, y: 100, w: 150, h: 100,
    });

    // Create an arrow bound to both
    applyToolCall(doc, 'create_arrow', {
      intent: 'Seam 6 arrow',
      shapeId: 'seam6-arrow',
      fromId: 'seam6-src',
      toId: 'seam6-tgt',
      text: 'Arrow text',
      color: 'black',
    });

    // Binding records have no x/y — validate shapes only through bridge
    const v = validateBridgeState(shapeRecords(doc));
    expect(v.valid).toBe(true);

    // All records (including bindings) must pass the tldraw validator
    for (const shape of allShapes(doc)) {
      const tl = toTLRecord(shape);
      validateTldrawRecord(tl);
    }
  });

  it('line shape via create_shape passes the tldraw validator', () => {
    const doc = makeDoc();
    applyToolCall(doc, 'create_shape', {
      shape: {
        _type: 'line',
        shapeId: 'seam6-line',
        x1: 50, y1: 50, x2: 250, y2: 150,
        color: 'black',
      },
    } as any);

    const v = validateBridgeState(doc.records);
    expect(v.valid).toBe(true);

    for (const shape of allShapes(doc)) {
      const tl = toTLRecord(shape);
      validateTldrawRecord(tl);
    }
  });

  it('frame shape via create_shape passes the tldraw validator', () => {
    const doc = makeDoc();
    applyToolCall(doc, 'create_shape', {
      shape: {
        _type: 'frame',
        shapeId: 'seam6-frame',
        x: 100, y: 100, w: 300, h: 200,
        name: 'Test Frame',
        color: 'black',
      },
    } as any);

    const v = validateBridgeState(doc.records);
    expect(v.valid).toBe(true);

    for (const shape of allShapes(doc)) {
      const tl = toTLRecord(shape);
      validateTldrawRecord(tl);
    }
  });

  it('delete_shape removes the shape and leaves valid bridge state', () => {
    const doc = makeDoc();
    applyToolCall(doc, 'create_concept', {
      intent: 'Temp shape',
      _type: 'note',
      shapeId: 'seam6-temp',
      text: 'Delete me',
      x: 0, y: 0,
      color: 'black',
    });

    expect(doc.records['shape:seam6-temp']).toBeDefined();

    applyToolCall(doc, 'delete_shape', { shapeId: 'seam6-temp', intent: 'Cleanup' });

    expect(doc.records['shape:seam6-temp']).toBeUndefined();

    const v = validateBridgeState(doc.records);
    expect(v.valid).toBe(true);
    expect(v.errors).toHaveLength(0);
  });

  it('round-trip through toTLRecord and fromTLRecord preserves shape identity', () => {
    const doc = makeDoc();
    applyToolCall(doc, 'create_concept', {
      intent: 'Round-trip via applyToolCall',
      _type: 'text',
      shapeId: 'seam6-roundtrip',
      text: 'Identity preserved',
      x: 200, y: 300,
      color: 'black',
    });

    const shape = doc.records['shape:seam6-roundtrip']!;
    expect(shape).toBeDefined();

    const asTldraw = toTLRecord(shape);
    validateTldrawRecord(asTldraw);

    const back = fromTLRecord(asTldraw);
    expect(back.id).toBe('shape:seam6-roundtrip');
    expect(back.type).toBe('text');
  });
});
