import { stringToRichText } from './rich-text';
import { ANCHOR_TO_TEXT_ALIGN, DEFAULT_COLOR } from './constants';
import type { FactoryTextInput, FactoryOutput } from './types';

export function createTextShape(input: FactoryTextInput, index: string = 'a1'): FactoryOutput {
  const id = `shape:${input.shapeId}`;
  const text = input.text ?? '';
  const maxWidth = input.maxWidth ?? null;
  const autoSize = maxWidth == null || maxWidth === null;
  const anchor = input.anchor ?? 'top-left';
  const font = 'draw';
  const w = autoSize ? 200 : maxWidth!;

  const record = {
    id,
    typeName: 'shape',
    type: 'text',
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
      font,
      textAlign: ANCHOR_TO_TEXT_ALIGN[anchor] ?? 'middle',
      autoSize,
      scale: input.fontSize ? Math.min(input.fontSize / 16, 2.5) : 1,
      size: input.fontSize ? (input.fontSize <= 16 ? 's' : input.fontSize <= 24 ? 'm' : 'l') : 's',
      w,
      labelColor: 'black',
      richText: stringToRichText(text),
    },
  };

  return { records: { [id]: record } };
}
