import { stringToRichText } from './rich-text';
import {
  DEFAULT_COLOR,
  DEFAULT_FILL,
  DEFAULT_W,
  DEFAULT_H,
  geoTypeToTldrawGeo,
  distillerFillToTldrawFill,
} from './constants';
import type { FactoryGeoInput, FactoryOutput } from './types';

export function createGeoShape(input: FactoryGeoInput): FactoryOutput {
  const id = `shape:${input.shapeId}`;
  const geo = geoTypeToTldrawGeo(input._type);
  const text = input.text ?? '';
  const w = input.w ?? DEFAULT_W;
  const h = input.h ?? DEFAULT_H;
  const fill = distillerFillToTldrawFill(input.fill ?? DEFAULT_FILL);

  const record = {
    id,
    typeName: 'shape',
    type: 'geo',
    x: input.x,
    y: input.y,
    rotation: 0,
    index: 'a1',
    parentId: 'page:page',
    isLocked: false,
    opacity: 1,
    meta: { note: input.note ?? '' },
    props: {
      geo,
      w,
      h,
      color: input.color ?? DEFAULT_COLOR,
      fill,
      dash: 'draw',
      size: 's',
      scale: 1,
      font: 'draw',
      align: 'middle',
      verticalAlign: 'middle',
      growY: 0,
      labelColor: 'black',
      richText: stringToRichText(text),
      fontSizeAdjustment: 0,
      url: input.url ?? '',
    },
  };

  return { records: { [id]: record } };
}
