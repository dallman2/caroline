import { stringToRichText } from './rich-text';
import { DEFAULT_COLOR } from './constants';
import type { FactoryNoteInput, FactoryOutput } from './types';

export function createNoteShape(input: FactoryNoteInput, index: string = 'a1'): FactoryOutput {
  const id = `shape:${input.shapeId}`;
  const text = input.text ?? '';

  const record = {
    id,
    typeName: 'shape',
    type: 'note',
    x: input.x,
    y: input.y,
    rotation: 0,
    index,
    parentId: 'page:page',
    isLocked: false,
    opacity: 1,
    meta: { note: input.note ?? '' },
    props: {
      color: input.color ?? DEFAULT_COLOR,
      font: 'draw',
      align: 'middle',
      growY: 0,
      size: 's',
      scale: 1,
      verticalAlign: 'middle',
      labelColor: 'black',
      richText: stringToRichText(text),
      fontSizeAdjustment: 0,
      url: '',
    },
  };

  return { records: { [id]: record } };
}
