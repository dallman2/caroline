import { DEFAULT_COLOR } from './constants';
import type { FactoryLineInput, FactoryOutput } from './types';

export function createLineShape(input: FactoryLineInput, index: string = 'a1'): FactoryOutput {
  const id = `shape:${input.shapeId}`;
  const x1 = input.x1;
  const y1 = input.y1;
  const x2 = input.x2;
  const y2 = input.y2;
  const minX = Math.min(x1, x2);
  const minY = Math.min(y1, y2);

  const record = {
    id,
    typeName: 'shape',
    type: 'line',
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
      spline: 'line',
      points: {
        a1: { id: 'a1', index: 'a1', x: x1 - minX, y: y1 - minY },
        a2: { id: 'a2', index: 'a2', x: x2 - minX, y: y2 - minY },
      },
    },
  };

  return { records: { [id]: record } };
}
