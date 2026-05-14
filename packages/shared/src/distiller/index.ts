import { z } from 'zod';
import type { OpenAI } from 'openai';
import type { WhiteboardDoc } from '../schemas/automerge';
import { FOCUSED_TO_GEO_TYPES } from '../tldraw-agent/format/convertFocusedShapeToTldrawShape';
import type { FocusedGeoShapeType } from '../tldraw-agent/format/FocusedGeoShapeType';
import {
  DistillerCreateAction,
  DistillerUpdateAction,
  DistillerDeleteAction,
  type DistillerCreateActionType,
  type DistillerUpdateActionType,
  type DistillerDeleteActionType,
} from './DistillerShapeSchema';
import { coerceDistillerArgs, type CoercionWarning } from './coerce';

function stringToRichText(text: string) {
  return {
    type: 'doc',
    content: [
      {
        type: 'paragraph',
        content: [
          {
            type: 'text',
            text,
          },
        ],
      },
    ],
  };
}

export {
  DistillerCreateAction,
  DistillerUpdateAction,
  DistillerDeleteAction,
  type DistillerCreateActionType,
  type DistillerUpdateActionType,
  type DistillerDeleteActionType,
} from './DistillerShapeSchema';

export { coerceDistillerArgs, type CoercionWarning, type CoercionResult } from './coerce';

export type ValidatedToolCall =
  | { success: true; name: 'create_shape'; data: DistillerCreateActionType; warnings?: CoercionWarning[] }
  | { success: true; name: 'update_shape'; data: DistillerUpdateActionType; warnings?: CoercionWarning[] }
  | { success: true; name: 'delete_shape'; data: DistillerDeleteActionType; warnings?: CoercionWarning[] }
  | { success: false; error?: string };

/**
 * Definitions for the tools the LLM can use to manipulate the whiteboard.
 */
export const WHITEBOARD_TOOLS: OpenAI.Chat.ChatCompletionTool[] = [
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
                enum: ['text', 'note', 'rectangle', 'ellipse', 'triangle', 'arrow', 'line'],
                description: 'Shape type. For geometric shapes (rectangle, ellipse, triangle), provide w and h.'
              },
              x: { type: 'number', description: 'X position. REQUIRED for text, note, and geo shapes. DO NOT use for arrows/lines.' },
              y: { type: 'number', description: 'Y position. REQUIRED for text, note, and geo shapes. DO NOT use for arrows/lines.' },
              text: { type: 'string', description: 'Text content for text, note, or geo shapes.' },
              color: {
                type: 'string',
                enum: ['black', 'red', 'light-red', 'blue', 'light-blue', 'green', 'light-green', 'orange', 'yellow', 'violet', 'light-violet', 'grey', 'white']
              },
              anchor: { type: 'string', enum: ['top-left', 'top-center', 'top-right', 'center-left', 'center', 'center-right', 'bottom-left', 'bottom-center', 'bottom-right'], default: 'top-left' },
              note: { type: 'string', description: 'Internal metadata/note for the shape.' },
              shapeId: { type: 'string', description: 'A unique identifier for the shape (without "shape:" prefix).' },
              w: { type: 'number', description: 'Width for geo shapes (rectangle, ellipse, triangle). Defaults to 200.' },
              h: { type: 'number', description: 'Height for geo shapes. Defaults to 100.' },
              fill: { type: 'string', enum: ['none', 'tint', 'solid', 'background', 'pattern'], description: 'Fill style for geo shapes. Defaults to none.' },
              x1: { type: 'number', description: 'Start X for arrows and lines. DO NOT use for text/note/geo shapes.' },
              y1: { type: 'number', description: 'Start Y for arrows and lines. DO NOT use for text/note/geo shapes.' },
              x2: { type: 'number', description: 'End X for arrows and lines. DO NOT use for text/note/geo shapes.' },
              y2: { type: 'number', description: 'End Y for arrows and lines. DO NOT use for text/note/geo shapes.' },
              fromId: { type: 'string', description: 'Shape ID that the arrow starts from. ONLY for arrows.', nullable: true },
              toId: { type: 'string', description: 'Shape ID that the arrow points to. ONLY for arrows.', nullable: true },
            },
            required: ['_type', 'shapeId']
          }
        },
        required: ['intent', 'shape']
      }
    }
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
              color: { type: 'string', enum: ['black', 'red', 'light-red', 'blue', 'light-blue', 'green', 'light-green', 'orange', 'yellow', 'violet', 'light-violet', 'grey', 'white'] }
            },
            required: ['shapeId']
          }
        },
        required: ['intent', 'update']
      }
    }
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
          shapeId: { type: 'string' }
        },
        required: ['intent', 'shapeId']
      }
    }
  }
];

/**
 * Sanity Layer: Coerces and validates LLM-emitted tool calls using distiller-specific schemas.
 * Returns the validated/defaulted data on success, or { success: false } on failure.
 * Includes coercion warnings when data was normalized (e.g., case fixes, string→number).
 */
export function validateToolCall(name: string, args: Record<string, unknown>): ValidatedToolCall {
  try {
    const { coerced, warnings, coercedToolName } = coerceDistillerArgs(name, args);

    const formatZodError = (err: z.ZodError): string =>
      err.issues.map(i => `${i.path.join('.')}: ${i.message}`).join('; ');

    switch (coercedToolName) {
      case 'create_shape': {
        const result = DistillerCreateAction.safeParse(coerced);
        if (result.success) return { success: true, name: 'create_shape', data: result.data, ...(warnings.length > 0 ? { warnings } : {}) };
        return { success: false, error: formatZodError(result.error) };
      }
      case 'update_shape': {
        const result = DistillerUpdateAction.safeParse(coerced);
        if (result.success) return { success: true, name: 'update_shape', data: result.data, ...(warnings.length > 0 ? { warnings } : {}) };
        return { success: false, error: formatZodError(result.error) };
      }
      case 'delete_shape': {
        const result = DistillerDeleteAction.safeParse(coerced);
        if (result.success) return { success: true, name: 'delete_shape', data: result.data, ...(warnings.length > 0 ? { warnings } : {}) };
        return { success: false, error: formatZodError(result.error) };
      }
      default:
        return { success: false, error: `Unknown tool: ${coercedToolName}` };
    }
  } catch {
    return { success: false };
  }
}

const GEO_SHAPE_TYPES = new Set<string>(Object.keys(FOCUSED_TO_GEO_TYPES));

/**
 * Tool Executor: Maps validated distiller actions to Automerge document changes.
 */
export function applyToolCall(
  doc: WhiteboardDoc,
  name: string,
  args: Record<string, unknown>
): void {
  if (!doc) return;
  if (!doc.records) {
    doc.records = {};
  }

  switch (name) {
    case 'create_shape': {
      const { shape } = args as DistillerCreateActionType;
      const id = `shape:${shape.shapeId}`;

      if (shape._type === 'text') {
        doc.records[id] = {
          id,
          typeName: 'shape',
          type: 'text',
          x: shape.x,
          y: shape.y,
          rotation: 0,
          index: 'a1',
          parentId: 'page:page',
          isLocked: false,
          opacity: 1,
          meta: { note: shape.note },
          props: {
            text: shape.text,
            color: shape.color,
            font: 'draw',
            textAlign: 'middle',
            autoSize: true,
            scale: 1,
            w: 200,
          },
        };
      } else if (shape._type === 'note') {
        doc.records[id] = {
          id,
          typeName: 'shape',
          type: 'note',
          x: shape.x,
          y: shape.y,
          rotation: 0,
          index: 'a1',
          parentId: 'page:page',
          isLocked: false,
          opacity: 1,
          meta: { note: shape.note },
          props: {
            color: shape.color,
            font: 'draw',
            align: 'middle',
            growY: 0,
            size: 's',
            scale: 1,
            verticalAlign: 'middle',
            labelColor: 'black',
            richText: stringToRichText(shape.text || ''),
            fontSizeAdjustment: 0,
            url: '',
          },
        };
      } else if (shape._type === 'arrow') {
        const x1 = shape.x1;
        const y1 = shape.y1;
        const x2 = shape.x2;
        const y2 = shape.y2;
        const minX = Math.min(x1, x2);
        const minY = Math.min(y1, y2);

        doc.records[id] = {
          id,
          typeName: 'shape',
          type: 'arrow',
          x: minX,
          y: minY,
          rotation: 0,
          index: 'a1',
          parentId: 'page:page',
          isLocked: false,
          opacity: 1,
          meta: { note: shape.note },
          props: {
            color: shape.color,
            dash: 'draw',
            size: 's',
            scale: 1,
            fill: 'none',
            font: 'draw',
            arrowheadStart: 'none',
            arrowheadEnd: 'arrow',
            start: { x: x1 - minX, y: y1 - minY },
            end: { x: x2 - minX, y: y2 - minY },
            bend: 0,
            labelColor: 'black',
            richText: stringToRichText(shape.text || ''),
            fontSizeAdjustment: 0,
          },
        };
      } else if (shape._type === 'line') {
        const x1 = shape.x1;
        const y1 = shape.y1;
        const x2 = shape.x2;
        const y2 = shape.y2;
        const minX = Math.min(x1, x2);
        const minY = Math.min(y1, y2);

        doc.records[id] = {
          id,
          typeName: 'shape',
          type: 'line',
          x: minX,
          y: minY,
          rotation: 0,
          index: 'a1',
          parentId: 'page:page',
          isLocked: false,
          opacity: 1,
          meta: { note: shape.note },
          props: {
            color: shape.color,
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
      } else if (GEO_SHAPE_TYPES.has(shape._type)) {
        const geoType = FOCUSED_TO_GEO_TYPES[shape._type as FocusedGeoShapeType];

        doc.records[id] = {
          id,
          typeName: 'shape',
          type: 'geo',
          x: shape.x,
          y: shape.y,
          rotation: 0,
          index: 'a1',
          parentId: 'page:page',
          isLocked: false,
          opacity: 1,
          meta: { note: shape.note },
          props: {
            geo: geoType,
            w: shape.w,
            h: shape.h,
            color: shape.color,
            fill: shape.fill === 'background' || shape.fill === 'tint' ? 'semi' : shape.fill,
            dash: 'draw',
            size: 's',
            scale: 1,
            font: 'draw',
            align: 'middle',
            verticalAlign: 'middle',
            growY: 0,
            labelColor: 'black',
            richText: stringToRichText(shape.text || ''),
            fontSizeAdjustment: 0,
            url: '',
          },
        };
      }
      break;
    }

    case 'update_shape': {
      const { update } = args as DistillerUpdateActionType;
      const id = `shape:${update.shapeId}`;
      const existing = doc.records[id] as Record<string, unknown> | undefined;
      if (existing) {
        const props = existing.props as Record<string, unknown> | undefined;
        if (update.text !== undefined && props) {
          props.richText = stringToRichText(update.text);
          if (existing.type === 'text') {
            props.text = update.text;
          }
        }
        if (update.x !== undefined) existing.x = update.x;
        if (update.y !== undefined) existing.y = update.y;
        if (update.color !== undefined && props) {
          props.color = update.color;
        }
      }
      break;
    }

    case 'delete_shape': {
      const { shapeId } = args as DistillerDeleteActionType;
      const id = `shape:${shapeId}`;
      delete doc.records[id];
      break;
    }
  }
}
