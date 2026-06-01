import { z } from 'zod';
import { FocusedGeoShapeTypeSchema } from '../tldraw-agent/format/FocusedGeoShapeType';

const DistillerColor = z.enum([
  'black', 'red', 'light-red', 'blue', 'light-blue', 'green', 'light-green',
  'orange', 'yellow', 'violet', 'light-violet', 'grey', 'white',
]).default('black');

const DistillerAnchor = z.enum([
  'bottom-center', 'bottom-left', 'bottom-right',
  'center-left', 'center-right', 'center',
  'top-center', 'top-left', 'top-right',
]).default('top-left');

const DistillerFill = z.enum(['none', 'tint', 'background', 'solid', 'pattern']).default('none');

const DistillerTextShape = z.object({
  _type: z.literal('text'),
  shapeId: z.string(),
  x: z.number().default(0),
  y: z.number().default(0),
  text: z.string().default(''),
  color: DistillerColor,
  anchor: DistillerAnchor,
  note: z.string().default(''),
  maxWidth: z.number().nullable().default(null),
  fontSize: z.number().optional(),
});

const DistillerNoteShape = z.object({
  _type: z.literal('note'),
  shapeId: z.string(),
  x: z.number().default(0),
  y: z.number().default(0),
  text: z.string().default(''),
  color: DistillerColor,
  note: z.string().default(''),
});

const DistillerGeoShape = z.object({
  _type: FocusedGeoShapeTypeSchema,
  shapeId: z.string(),
  x: z.number().default(0),
  y: z.number().default(0),
  w: z.number().default(200),
  h: z.number().default(100),
  text: z.string().optional(),
  color: DistillerColor,
  fill: DistillerFill,
  note: z.string().default(''),
  url: z.string().optional(),
});

const DistillerArrowShape = z.object({
  _type: z.literal('arrow'),
  shapeId: z.string(),
  x1: z.number().default(0),
  y1: z.number().default(0),
  x2: z.number().default(100),
  y2: z.number().default(100),
  text: z.string().optional(),
  color: DistillerColor,
  fromId: z.string().nullable().default(null),
  toId: z.string().nullable().default(null),
  note: z.string().default(''),
});

const DistillerLineShape = z.object({
  _type: z.literal('line'),
  shapeId: z.string(),
  x1: z.number().default(0),
  y1: z.number().default(0),
  x2: z.number().default(100),
  y2: z.number().default(0),
  color: DistillerColor,
  note: z.string().default(''),
});

export const DistillerShapeSchema = z.discriminatedUnion('_type', [
  DistillerTextShape,
  DistillerNoteShape,
  DistillerGeoShape,
  DistillerArrowShape,
  DistillerLineShape,
]);

export type DistillerShape = z.infer<typeof DistillerShapeSchema>;

export const DistillerCreateAction = z.object({
  intent: z.string(),
  shape: DistillerShapeSchema,
});

export type DistillerCreateActionType = z.infer<typeof DistillerCreateAction>;

export const DistillerUpdateAction = z.object({
  intent: z.string(),
  update: z.object({
    shapeId: z.string(),
    text: z.string().optional(),
    x: z.number().optional(),
    y: z.number().optional(),
    color: DistillerColor.optional(),
  }),
});

export type DistillerUpdateActionType = z.infer<typeof DistillerUpdateAction>;

export const DistillerDeleteAction = z.object({
  intent: z.string(),
  shapeId: z.string(),
});

export type DistillerDeleteActionType = z.infer<typeof DistillerDeleteAction>;
