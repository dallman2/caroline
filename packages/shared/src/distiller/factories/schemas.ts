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
  maxWidth: z.number().nullable().default(null),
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

export const FactoryShapeSchema = z.discriminatedUnion('_type', [
  FactoryTextSchema,
  FactoryNoteSchema,
  FactoryGeoSchema,
  FactoryArrowSchema,
  FactoryLineSchema,
]);

export const FactoryCreateActionSchema = z.object({
  intent: z.string(),
  shape: FactoryShapeSchema,
});

export type FactoryCreateActionType = z.infer<typeof FactoryCreateActionSchema>;

export const WHITEBOARD_FACTORY_TOOLS = [
  {
    type: 'function',
    function: {
      name: 'create_shape',
      description: 'Creates a new shape on the canvas.',
      parameters: {
        type: 'object',
        properties: {
          intent: { type: 'string', description: 'The reason for creating this shape.' },
          shape: {
            type: 'object',
            properties: {
              _type: {
                type: 'string',
                enum: [
                  'text', 'note',
                  'rectangle', 'ellipse', 'triangle', 'diamond', 'hexagon', 'pill', 'cloud',
                  'x-box', 'check-box', 'heart', 'pentagon', 'octagon', 'star',
                  'parallelogram-right', 'parallelogram-left', 'trapezoid',
                  'fat-arrow-right', 'fat-arrow-left', 'fat-arrow-up', 'fat-arrow-down',
                  'arrow', 'line',
                ],
                description: 'Shape type. For geometric shapes (rectangle, ellipse, etc.), provide w and h. For arrows/lines, use x1/y1/x2/y2.',
              },
              shapeId: { type: 'string', description: 'A unique identifier for the shape (without "shape:" prefix).' },
              x: { type: 'number', description: 'X position. REQUIRED for text, note, and geo shapes. DO NOT use for arrows/lines.' },
              y: { type: 'number', description: 'Y position. REQUIRED for text, note, and geo shapes. DO NOT use for arrows/lines.' },
              text: { type: 'string', description: 'Text content for text, note, or geo shapes.' },
              color: {
                type: 'string',
                enum: ['black', 'red', 'light-red', 'blue', 'light-blue', 'green', 'light-green', 'orange', 'yellow', 'violet', 'light-violet', 'grey', 'white'],
              },
              anchor: {
                type: 'string',
                enum: ['top-left', 'top-center', 'top-right', 'center-left', 'center', 'center-right', 'bottom-left', 'bottom-center', 'bottom-right'],
                default: 'top-left',
              },
              note: { type: 'string', description: 'Internal metadata/note for the shape.' },
              w: { type: 'number', description: 'Width for geo shapes. Defaults to 200.' },
              h: { type: 'number', description: 'Height for geo shapes. Defaults to 100.' },
              fill: {
                type: 'string',
                enum: ['none', 'tint', 'solid', 'background', 'pattern'],
                description: 'Fill style for geo shapes. Defaults to none.',
              },
              url: { type: 'string', description: 'URL for image shapes. Optional.' },
              x1: { type: 'number', description: 'Start X for arrows and lines. DO NOT use for text/note/geo shapes.' },
              y1: { type: 'number', description: 'Start Y for arrows and lines. DO NOT use for text/note/geo shapes.' },
              x2: { type: 'number', description: 'End X for arrows and lines. DO NOT use for text/note/geo shapes.' },
              y2: { type: 'number', description: 'End Y for arrows and lines. DO NOT use for text/note/geo shapes.' },
              fromId: { type: 'string', description: 'Shape ID that the arrow starts from. ONLY for arrows.', nullable: true },
              toId: { type: 'string', description: 'Shape ID that the arrow points to. ONLY for arrows.', nullable: true },
              fontSize: { type: 'number', description: 'Font size hint for text shapes.' },
              maxWidth: { type: 'number', description: 'Maximum width for text shapes. Constrains wrapping.', nullable: true },
            },
            required: ['_type', 'shapeId'],
          },
        },
        required: ['intent', 'shape'],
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
