import { FOCUSED_TO_GEO_TYPES } from '../../tldraw-agent/format/convertFocusedShapeToTldrawShape';
import type { FocusedGeoShapeType } from '../../tldraw-agent/format/FocusedGeoShapeType';

export const DISTILLER_COLORS = [
  'black', 'red', 'light-red', 'blue', 'light-blue', 'green', 'light-green',
  'orange', 'yellow', 'violet', 'light-violet', 'grey', 'white',
] as const;

export const DISTILLER_ANCHORS = [
  'bottom-center', 'bottom-left', 'bottom-right',
  'center-left', 'center-right', 'center',
  'top-center', 'top-left', 'top-right',
] as const;

export const DISTILLER_FILLS = ['none', 'tint', 'background', 'solid', 'pattern'] as const;

export type DistillerColor = (typeof DISTILLER_COLORS)[number];
export type DistillerAnchor = (typeof DISTILLER_ANCHORS)[number];
export type DistillerFill = (typeof DISTILLER_FILLS)[number];

export const DEFAULT_COLOR = 'black';
export const DEFAULT_FILL = 'none';
export const DEFAULT_ANCHOR = 'top-left';
export const DEFAULT_W = 200;
export const DEFAULT_H = 100;

export const GEO_SHAPE_TYPES: ReadonlySet<string> = new Set(Object.keys(FOCUSED_TO_GEO_TYPES));

export function geoTypeToTldrawGeo(geoType: FocusedGeoShapeType): string {
  return FOCUSED_TO_GEO_TYPES[geoType];
}

export function distillerFillToTldrawFill(
  fill: string
): 'none' | 'semi' | 'solid' | 'pattern' {
  if (fill === 'background' || fill === 'tint') return 'semi';
  if (fill === 'solid' || fill === 'pattern') return fill;
  return 'none';
}

export const ANCHOR_TO_TEXT_ALIGN: Record<string, string> = {
  'top-left': 'start',
  'center-left': 'start',
  'bottom-left': 'start',
  'top-center': 'middle',
  'center': 'middle',
  'bottom-center': 'middle',
  'top-right': 'end',
  'center-right': 'end',
  'bottom-right': 'end',
};
