import { stringToRichText } from './rich-text';
import { DEFAULT_COLOR } from './constants';
import type { FactoryArrowInput, FactoryOutput } from './types';
import type { ShapeRecord } from '../../schemas/automerge';

export function createArrowShape(input: FactoryArrowInput): FactoryOutput {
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
    index: 'a1',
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
      richText: stringToRichText(text),
      fontSizeAdjustment: 0,
    },
  };

  records[id] = arrowRecord;

  const fromId = input.fromId ?? null;
  const toId = input.toId ?? null;

  if (fromId) {
    records[`binding:${input.shapeId}:start`] = {
      id: `binding:${input.shapeId}:start`,
      typeName: 'binding',
      type: 'arrow',
      fromId: id,
      toId: `shape:${fromId}`,
      props: {
        normalizedAnchor: { x: 0.5, y: 0.5 },
        isExact: false,
        isPrecise: false,
        terminal: 'start',
      },
      meta: {},
    };
  }

  if (toId) {
    records[`binding:${input.shapeId}:end`] = {
      id: `binding:${input.shapeId}:end`,
      typeName: 'binding',
      type: 'arrow',
      fromId: id,
      toId: `shape:${toId}`,
      props: {
        normalizedAnchor: { x: 0.5, y: 0.5 },
        isExact: false,
        isPrecise: false,
        terminal: 'end',
      },
      meta: {},
    };
  }

  return { records };
}
