import { DEFAULT_COLOR, DEFAULT_W, DEFAULT_H } from './constants';
import type { FactoryFrameInput, FactoryOutput } from './types';

export function createFrameShape(input: FactoryFrameInput, index: string = 'a1'): FactoryOutput {
  const id = `shape:${input.shapeId}`;
  const name = input.name ?? '';
  const w = input.w ?? DEFAULT_W;
  const h = input.h ?? DEFAULT_H;

  const record = {
    id,
    typeName: 'shape',
    type: 'frame',
    x: input.x,
    y: input.y,
    rotation: 0,
    index,
    parentId: 'page:page',
    isLocked: false,
    opacity: 1,
    meta: { note: input.note ?? '' },
    props: {
      name,
      w,
      h,
      color: input.color ?? DEFAULT_COLOR,
    },
  };

  return { records: { [id]: record } };
}
