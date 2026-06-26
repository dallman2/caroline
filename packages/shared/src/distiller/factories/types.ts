import type { FocusedGeoShapeType } from '../../tldraw-agent/format/FocusedGeoShapeType';
import type { ShapeRecord } from '../../schemas/automerge';

export interface FactoryTextInput {
  _type: 'text';
  shapeId: string;
  x: number;
  y: number;
  text: string;
  color?: string;
  anchor?: string;
  note?: string;
  fontSize?: number;
  maxWidth?: number | null;
}

export interface FactoryNoteInput {
  _type: 'note';
  shapeId: string;
  x: number;
  y: number;
  text?: string;
  color?: string;
  note?: string;
}

export interface FactoryGeoInput {
  _type: FocusedGeoShapeType;
  shapeId: string;
  x: number;
  y: number;
  w?: number;
  h?: number;
  text?: string;
  color?: string;
  fill?: string;
  note?: string;
  url?: string;
}

export interface FactoryArrowInput {
  _type: 'arrow';
  shapeId: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  fromId?: string | null;
  toId?: string | null;
  text?: string;
  color?: string;
  note?: string;
}

export interface FactoryLineInput {
  _type: 'line';
  shapeId: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color?: string;
  note?: string;
}

export interface FactoryFrameInput {
  _type: 'frame';
  shapeId: string;
  x: number;
  y: number;
  w?: number;
  h?: number;
  name?: string;
  color?: string;
  note?: string;
}

export type FactoryShapeInput =
  | FactoryTextInput
  | FactoryNoteInput
  | FactoryGeoInput
  | FactoryArrowInput
  | FactoryLineInput
  | FactoryFrameInput;

export interface FactoryOutput {
  records: Record<string, ShapeRecord>;
}
