import { z } from 'zod';
import { FocusedGeoShapeTypeSchema } from '../../tldraw-agent/format/FocusedGeoShapeType';
import { DISTILLER_COLORS, DISTILLER_ANCHORS, DISTILLER_FILLS } from './constants';

const COLOR_VALUES: [string, ...string[]] = [...DISTILLER_COLORS] as [string, ...string[]];
const ANCHOR_VALUES: [string, ...string[]] = [...DISTILLER_ANCHORS] as [string, ...string[]];
const FILL_VALUES: [string, ...string[]] = [...DISTILLER_FILLS] as [string, ...string[]];

const FactoryColor = z.enum(COLOR_VALUES).default('black');
const FactoryAnchor = z.enum(ANCHOR_VALUES).default('top-left');
const FactoryFill = z.enum(FILL_VALUES).default('none');

export const FactoryTextSchema = z.object({
  _type: z.literal('text'),
  shapeId: z.string(),
  x: z.number().default(0),
  y: z.number().default(0),
  text: z.string().default(''),
  color: FactoryColor,
  anchor: FactoryAnchor,
  note: z.string().default(''),
  fontSize: z.number().optional(),
  maxWidth: z.number().nullable().default(400),
});

export const FactoryNoteSchema = z.object({
  _type: z.literal('note'),
  shapeId: z.string(),
  x: z.number().default(0),
  y: z.number().default(0),
  text: z.string().default(''),
  color: FactoryColor,
  note: z.string().default(''),
});

export const FactoryGeoSchema = z.object({
  _type: FocusedGeoShapeTypeSchema,
  shapeId: z.string(),
  x: z.number().default(0),
  y: z.number().default(0),
  w: z.number().default(200),
  h: z.number().default(100),
  text: z.string().optional(),
  color: FactoryColor,
  fill: FactoryFill,
  note: z.string().default(''),
  url: z.string().optional(),
});

export const FactoryArrowSchema = z.object({
  _type: z.literal('arrow'),
  shapeId: z.string(),
  x1: z.number().default(0),
  y1: z.number().default(0),
  x2: z.number().default(100),
  y2: z.number().default(100),
  text: z.string().optional(),
  color: FactoryColor,
  fromId: z.string().nullable().default(null),
  toId: z.string().nullable().default(null),
  note: z.string().default(''),
});

export const FactoryLineSchema = z.object({
  _type: z.literal('line'),
  shapeId: z.string(),
  x1: z.number().default(0),
  y1: z.number().default(0),
  x2: z.number().default(100),
  y2: z.number().default(0),
  color: FactoryColor,
  note: z.string().default(''),
});

export const FactoryFrameSchema = z.object({
  _type: z.literal('frame'),
  shapeId: z.string(),
  x: z.number().default(0),
  y: z.number().default(0),
  w: z.number().default(400),
  h: z.number().default(300),
  name: z.string().default(''),
  color: FactoryColor,
  note: z.string().default(''),
});

export const FactoryShapeSchema = z.discriminatedUnion('_type', [
  FactoryTextSchema,
  FactoryNoteSchema,
  FactoryGeoSchema,
  FactoryArrowSchema,
  FactoryLineSchema,
  FactoryFrameSchema,
]);

export const FactoryCreateActionSchema = z.object({
  intent: z.string().min(1, 'intent must be non-empty'),
  shape: FactoryShapeSchema,
});

export type FactoryCreateActionType = z.infer<typeof FactoryCreateActionSchema>;

export const WHITEBOARD_FACTORY_TOOLS = [
  {
    type: 'function',
    function: {
      name: 'create_concept',
          description: 'Creates a new concept shape (text, note, or geometric shape) on the canvas. Prefer note for concept shapes — it has a card-like colored background that looks clean on a whiteboard. Use text only for brief inline labels.',
          parameters: {
        type: 'object',
        properties: {
          intent: { type: 'string', description: 'The reason for creating this concept shape.' },
          _type: {
            type: 'string',
            enum: [
              'text', 'note',
              'rectangle', 'ellipse', 'triangle', 'diamond', 'hexagon', 'pill', 'cloud',
              'x-box', 'check-box', 'heart', 'pentagon', 'octagon', 'star',
              'parallelogram-right', 'parallelogram-left', 'trapezoid',
              'fat-arrow-right', 'fat-arrow-left', 'fat-arrow-up', 'fat-arrow-down',
            ],
            description: 'Concept shape type. Use note for concept cards (recommended — colored background, clean appearance). Use text for brief inline labels. Or use a geometric shape type.',
          },
          shapeId: { type: 'string', description: 'A unique identifier for the shape (without "shape:" prefix).' },
          x: { type: 'number', description: 'X position on the canvas.' },
          y: { type: 'number', description: 'Y position on the canvas.' },
          text: { type: 'string', description: 'Text content for the concept shape.' },
          color: {
            type: 'string',
            enum: ['black', 'red', 'light-red', 'blue', 'light-blue', 'green', 'light-green', 'orange', 'yellow', 'violet', 'light-violet', 'grey', 'white'],
            description: 'Color for the shape.',
          },
          w: { type: 'number', description: 'Width for geo shapes. Defaults to 200.' },
          h: { type: 'number', description: 'Height for geo shapes. Defaults to 100.' },
          fill: {
            type: 'string',
            enum: ['none', 'tint', 'solid', 'background', 'pattern'],
            description: 'Fill style for geo shapes. Defaults to none.',
          },
          note: { type: 'string', description: 'Internal metadata/note for the shape.' },
          anchor: {
            type: 'string',
            enum: ['top-left', 'top-center', 'top-right', 'center-left', 'center', 'center-right', 'bottom-left', 'bottom-center', 'bottom-right'],
            description: 'Anchor point for text shapes. Determines text alignment relative to x,y position.',
          },
          fontSize: { type: 'number', description: 'Font size hint for text shapes.' },
          maxWidth: { type: 'number', description: 'Maximum width for text shapes. Constrains wrapping. Defaults to 400.', nullable: true },
        },
        required: ['intent', '_type', 'shapeId'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'create_arrow',
      description: 'Creates an arrow connecting two existing shapes on the canvas.',
      parameters: {
        type: 'object',
        properties: {
          intent: { type: 'string', description: 'The reason for creating this arrow connection.' },
          shapeId: { type: 'string', description: 'A unique identifier for the arrow (without "shape:" prefix).' },
          fromId: { type: 'string', description: 'The shapeId of the source shape the arrow starts from.' },
          toId: { type: 'string', description: 'The shapeId of the target shape the arrow points to.' },
          text: { type: 'string', description: 'Optional label text for the arrow.' },
          color: {
            type: 'string',
            enum: ['black', 'red', 'light-red', 'blue', 'light-blue', 'green', 'light-green', 'orange', 'yellow', 'violet', 'light-violet', 'grey', 'white'],
            description: 'Color for the arrow.',
          },
          note: { type: 'string', description: 'Internal metadata/note for the arrow.' },
        },
        required: ['intent', 'shapeId', 'fromId', 'toId'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'create_frame',
      description: 'Creates a frame to group and organize related shapes thematically.',
      parameters: {
        type: 'object',
        properties: {
          intent: { type: 'string', description: 'The reason for creating this frame.' },
          shapeId: { type: 'string', description: 'A unique identifier for the frame (without "shape:" prefix).' },
          name: { type: 'string', description: 'Frame name/title describing the theme or category.' },
          x: { type: 'number', description: 'X position on the canvas.' },
          y: { type: 'number', description: 'Y position on the canvas.' },
          w: { type: 'number', description: 'Width of the frame. Defaults to 400.' },
          h: { type: 'number', description: 'Height of the frame. Defaults to 300.' },
          color: {
            type: 'string',
            enum: ['black', 'red', 'light-red', 'blue', 'light-blue', 'green', 'light-green', 'orange', 'yellow', 'violet', 'light-violet', 'grey', 'white'],
            description: 'Color for the frame.',
          },
          note: { type: 'string', description: 'Internal metadata/note for the frame.' },
        },
        required: ['intent', 'shapeId', 'name'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'update_shape',
      description: 'Updates an existing shape on the canvas.',
      parameters: {
        type: 'object',
        properties: {
          intent: { type: 'string' },
          update: {
            type: 'object',
            properties: {
              shapeId: { type: 'string' },
              text: { type: 'string' },
              x: { type: 'number' },
              y: { type: 'number' },
              color: {
                type: 'string',
                enum: ['black', 'red', 'light-red', 'blue', 'light-blue', 'green', 'light-green', 'orange', 'yellow', 'violet', 'light-violet', 'grey', 'white'],
              },
              x1: { type: 'number', description: 'Start X endpoint. ONLY for arrows and lines.' },
              y1: { type: 'number', description: 'Start Y endpoint. ONLY for arrows and lines.' },
              x2: { type: 'number', description: 'End X endpoint. ONLY for arrows and lines.' },
              y2: { type: 'number', description: 'End Y endpoint. ONLY for arrows and lines.' },
              fromId: { type: 'string', description: 'Shape ID that the arrow starts from. Set to null to remove start binding. ONLY for arrows.', nullable: true },
              toId: { type: 'string', description: 'Shape ID that the arrow points to. Set to null to remove end binding. ONLY for arrows.', nullable: true },
            },
            required: ['shapeId'],
          },
        },
        required: ['intent', 'update'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'delete_shape',
      description: 'Deletes a shape from the canvas.',
      parameters: {
        type: 'object',
        properties: {
          intent: { type: 'string' },
          shapeId: { type: 'string' },
        },
        required: ['intent', 'shapeId'],
      },
    },
  },
];
