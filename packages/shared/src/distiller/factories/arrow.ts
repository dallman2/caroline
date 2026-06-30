import { DEFAULT_COLOR } from './constants';
import type { FactoryArrowInput, FactoryOutput } from './types';
import type { ShapeRecord } from '../../schemas/automerge';
import type { ShapeBounds } from '../../canvas/placement';
import { calculateArrowBindingAnchor } from '../../canvas/anchor';

function getShapeBounds(record: ShapeRecord): ShapeBounds {
  const x = typeof record.x === 'number' ? record.x : 0;
  const y = typeof record.y === 'number' ? record.y : 0;
  let width = 200;
  let height = 100;

  if (record.props && typeof record.props === 'object') {
    if (typeof (record.props as Record<string, unknown>).w === 'number') {
      width = (record.props as Record<string, unknown>).w as number;
    }
    if (typeof (record.props as Record<string, unknown>).h === 'number') {
      height = (record.props as Record<string, unknown>).h as number;
    }
  }

  if (width <= 0) width = 200;
  if (height <= 0) height = 100;

  return { x, y, width, height };
}

function computeAnchor(
  targetId: string,
  endpoint: { x: number; y: number },
  records: Record<string, ShapeRecord>
): { x: number; y: number } {
  const prefixed = targetId.startsWith('shape:') ? targetId : `shape:${targetId}`;
  const targetRecord = records[prefixed];
  if (!targetRecord) return { x: 0.5, y: 0.5 };

  const bounds = getShapeBounds(targetRecord);
  return calculateArrowBindingAnchor(bounds, endpoint);
}

export function createArrowShape(
  input: FactoryArrowInput,
  existingRecords?: Record<string, ShapeRecord>,
  index: string = 'a1',
): FactoryOutput {
  const id = `shape:${input.shapeId}`;
  const x1 = input.x1;
  const y1 = input.y1;
  const x2 = input.x2;
  const y2 = input.y2;
  const minX = Math.min(x1, x2);
  const minY = Math.min(y1, y2);
  const text = input.text ?? '';

  const records: Record<string, ShapeRecord> = {};

  const arrowRecord = {
    id,
    typeName: 'shape',
    type: 'arrow',
    x: minX,
    y: minY,
    rotation: 0,
    index,
    parentId: 'page:page',
    isLocked: false,
    opacity: 1,
    meta: { note: input.note ?? '' },
    props: {
      color: input.color ?? DEFAULT_COLOR,
      dash: 'draw',
      size: 's',
      scale: 1,
      fill: 'none',
      font: 'draw',
      arrowheadStart: 'none',
      arrowheadEnd: 'arrow',
      start: { x: x1 - minX, y: y1 - minY },
      end: { x: x2 - minX, y: y2 - minY },
      bend: 0,
      labelColor: 'black',
      kind: 'arc',
      text,
      labelPosition: 0.5,
      elbowMidPoint: 0.5,
    },
  };

  records[id] = arrowRecord;

  const fromId = input.fromId ?? null;
  const toId = input.toId ?? null;

  if (fromId) {
    const anchor = existingRecords
      ? computeAnchor(fromId, { x: x1, y: y1 }, existingRecords)
      : { x: 0.5, y: 0.5 };

    records[`binding:${input.shapeId}:start`] = {
      id: `binding:${input.shapeId}:start`,
      typeName: 'binding',
      type: 'arrow',
      fromId: id,
      toId: `shape:${fromId}`,
      props: {
        normalizedAnchor: anchor,
        isExact: !!existingRecords,
        isPrecise: !!existingRecords,
        terminal: 'start',
        snap: 'none',
      },
      meta: {},
    };
  }

  if (toId) {
    const anchor = existingRecords
      ? computeAnchor(toId, { x: x2, y: y2 }, existingRecords)
      : { x: 0.5, y: 0.5 };

    records[`binding:${input.shapeId}:end`] = {
      id: `binding:${input.shapeId}:end`,
      typeName: 'binding',
      type: 'arrow',
      fromId: id,
      toId: `shape:${toId}`,
      props: {
        normalizedAnchor: anchor,
        isExact: !!existingRecords,
        isPrecise: !!existingRecords,
        terminal: 'end',
        snap: 'none',
      },
      meta: {},
    };
  }

  return { records };
}
