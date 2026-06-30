import { z } from 'zod';
import type { OpenAI } from 'openai';
import type { WhiteboardDoc } from '../schemas/automerge';
import { logger } from '../observability/logger';
import {
  DistillerUpdateAction,
  DistillerDeleteAction,
  CreateConceptActionSchema,
  CreateArrowActionSchema,
  CreateFrameActionSchema,
  type DistillerUpdateActionType,
  type DistillerDeleteActionType,
  type CreateConceptActionType,
  type CreateArrowActionType,
  type CreateFrameActionType,
} from './DistillerShapeSchema';
import { coerceDistillerArgs, type CoercionWarning } from './coerce';
import { createShape, FactoryCreateActionSchema, WHITEBOARD_FACTORY_TOOLS } from './factories';
import type { FactoryCreateActionType } from './factories';
import type { FactoryShapeInput, FactoryArrowInput, FactoryFrameInput } from './factories/types';
import { stringToRichText } from './factories/rich-text';
import { findOpenSpace, getCentroid, getShapeBoundsFromDoc } from '../canvas/placement';

export { FactoryCreateActionSchema as DistillerCreateAction };
export type { FactoryCreateActionType as DistillerCreateActionType };
export { createLLMClient, getDefaultModel, isDeepSeekProvider, type DeepSeekChatCompletionCreateParams } from './llm-utils';
export { constructDistillerContext } from './context';
export { serializeWhiteboard } from './serializer';
export { fetchLobbyBuffer, mergeTranscripts, parseToolCalls, type StreamEntry, type MergedTranscript } from './pipeline';
export {
  DistillerUpdateAction,
  DistillerDeleteAction,
  CreateConceptActionSchema,
  CreateArrowActionSchema,
  CreateFrameActionSchema,
  type DistillerUpdateActionType,
  type DistillerDeleteActionType,
  type CreateConceptActionType,
  type CreateArrowActionType,
  type CreateFrameActionType,
};

export { coerceDistillerArgs, type CoercionWarning, type CoercionResult } from './coerce';

export { hasNearDuplicate, isArrowDuplicate } from './dedup';
export type { DedupResult } from './dedup';

export type ValidatedToolCall =
  | { success: true; name: 'create_shape'; data: FactoryCreateActionType; warnings?: CoercionWarning[] }
  | { success: true; name: 'create_concept'; data: CreateConceptActionType; warnings?: CoercionWarning[] }
  | { success: true; name: 'create_arrow'; data: CreateArrowActionType; warnings?: CoercionWarning[] }
  | { success: true; name: 'create_frame'; data: CreateFrameActionType; warnings?: CoercionWarning[] }
  | { success: true; name: 'update_shape'; data: DistillerUpdateActionType; warnings?: CoercionWarning[] }
  | { success: true; name: 'delete_shape'; data: DistillerDeleteActionType; warnings?: CoercionWarning[] }
  | { success: false; error?: string };

export type ToolCallArgs =
  | FactoryCreateActionType
  | CreateConceptActionType
  | CreateArrowActionType
  | CreateFrameActionType
  | DistillerUpdateActionType
  | DistillerDeleteActionType;

export const WHITEBOARD_TOOLS = WHITEBOARD_FACTORY_TOOLS as OpenAI.Chat.ChatCompletionTool[];

/**
 * Sanity Layer: Coerces and validates LLM-emitted tool calls using factory schemas.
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
        const result = FactoryCreateActionSchema.safeParse(coerced);
        if (result.success) return { success: true, name: 'create_shape', data: result.data, ...(warnings.length > 0 ? { warnings } : {}) };
        return { success: false, error: formatZodError(result.error) };
      }
      case 'create_concept': {
        const result = CreateConceptActionSchema.safeParse(coerced);
        if (result.success) return { success: true, name: 'create_concept', data: result.data, ...(warnings.length > 0 ? { warnings } : {}) };
        return { success: false, error: formatZodError(result.error) };
      }
      case 'create_arrow': {
        const result = CreateArrowActionSchema.safeParse(coerced);
        if (result.success) return { success: true, name: 'create_arrow', data: result.data, ...(warnings.length > 0 ? { warnings } : {}) };
        return { success: false, error: formatZodError(result.error) };
      }
      case 'create_frame': {
        const result = CreateFrameActionSchema.safeParse(coerced);
        if (result.success) return { success: true, name: 'create_frame', data: result.data, ...(warnings.length > 0 ? { warnings } : {}) };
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
  } catch (err) {
    return { success: false, error: `Unexpected validation error: ${err instanceof Error ? err.message : String(err)}` };
  }
}

/**
 * Tool Executor: Maps validated distiller actions to Automerge document changes.
 * Shape creation is delegated to deterministic factory functions.
 */
export function applyToolCall(
  doc: WhiteboardDoc,
  name: string,
  args: ToolCallArgs
): void {
  if (!doc) return;
  if (!doc.records) {
    doc.records = {};
  }

  // Compute a unique z-order index for the next shape based on the running
  // count of shapes already in the doc (including shapes added by prior calls
  // in this batch — doc.records is an Automerge mutable proxy).
  const nextShapeIndex = () => `a${Object.keys(doc.records).filter(k => k.startsWith('shape:')).length + 1}`;

  switch (name) {
    case 'create_shape': {
      const { shape } = args as FactoryCreateActionType;

      const existingBounds = getShapeBoundsFromDoc(doc.records);
      const center = getCentroid(existingBounds);

      const shapeType = shape._type;
      let preferredW = 200;
      let preferredH = 100;
      if (shapeType === 'note') { preferredW = 200; preferredH = 160; }
      else if (shapeType === 'rectangle' || shapeType === 'ellipse') { preferredW = 200; preferredH = 200; }
      else if (shapeType === 'arrow' || shapeType === 'line') { preferredW = 100; preferredH = 50; }

      const pos = findOpenSpace(existingBounds, center, { width: preferredW, height: preferredH });

      if (shapeType === 'arrow' || shapeType === 'line') {
        if (shapeType === 'arrow') {
          const hasBindings = !!(shape.fromId || shape.toId);

          if (hasBindings) {
            // LLM specified bindings: use its coordinates so arrow endpoints are near the bound shapes.
            // Only fill in missing defaults if the LLM omitted coordinates.
            if (shape.x1 === undefined) shape.x1 = pos.x;
            if (shape.y1 === undefined) shape.y1 = pos.y;
            if (shape.x2 === undefined) shape.x2 = pos.x + preferredW;
            if (shape.y2 === undefined) shape.y2 = pos.y;
          } else {
            // No bindings: auto-place in open space as a horizontal reference line.
            shape.x1 = pos.x;
            shape.y1 = pos.y;
            shape.x2 = pos.x + preferredW;
            shape.y2 = pos.y;
          }

          logger.debug('Arrow lifecycle: creating arrow shape', {
            shapeId: shape.shapeId,
            x1: shape.x1, y1: shape.y1, x2: shape.x2, y2: shape.y2,
            fromId: shape.fromId ?? null,
            toId: shape.toId ?? null,
            hasBindings,
            autoPlaced: !hasBindings,
          });
        } else {
          // Lines: always auto-place (no binding support).
          shape.x1 = pos.x;
          shape.y1 = pos.y;
          shape.x2 = pos.x + preferredW;
          shape.y2 = pos.y;
        }
      } else {
        shape.x = pos.x;
        shape.y = pos.y;
      }

      const output = createShape(shape as FactoryShapeInput, doc.records, nextShapeIndex());
      for (const [key, record] of Object.entries(output.records)) {
        doc.records[key] = record;
      }
      break;
    }

    case 'create_concept': {
      const cArgs = args as CreateConceptActionType;

      const existingBounds = getShapeBoundsFromDoc(doc.records);
      const center = getCentroid(existingBounds);

      const shapeType = cArgs._type;
      let preferredW = 200;
      let preferredH = 100;
      if (shapeType === 'note') { preferredW = 200; preferredH = 160; }
      else if (shapeType === 'rectangle' || shapeType === 'ellipse') { preferredW = 200; preferredH = 200; }

      const pos = findOpenSpace(existingBounds, center, { width: preferredW, height: preferredH });

      const shapeInput = {
        _type: cArgs._type,
        shapeId: cArgs.shapeId,
        x: pos.x,
        y: pos.y,
        text: cArgs.text,
        color: cArgs.color,
        anchor: cArgs.anchor,
        note: cArgs.note,
        fontSize: cArgs.fontSize,
        maxWidth: cArgs.maxWidth,
        w: cArgs.w,
        h: cArgs.h,
        fill: cArgs.fill,
      } as FactoryShapeInput;

      const output = createShape(shapeInput, doc.records, nextShapeIndex());
      for (const [key, record] of Object.entries(output.records)) {
        doc.records[key] = record;
      }
      break;
    }

    case 'create_arrow': {
      const aArgs = args as CreateArrowActionType;

      const existingBounds = getShapeBoundsFromDoc(doc.records);
      const center = getCentroid(existingBounds);
      const pos = findOpenSpace(existingBounds, center, { width: 100, height: 50 });

      const shapeInput: FactoryArrowInput = {
        _type: 'arrow',
        shapeId: aArgs.shapeId,
        fromId: aArgs.fromId,
        toId: aArgs.toId,
        text: aArgs.text,
        color: aArgs.color,
        note: aArgs.note,
        x1: pos.x,
        y1: pos.y,
        x2: pos.x + 100,
        y2: pos.y,
      };

      logger.debug('Arrow lifecycle: creating arrow shape via create_arrow', {
        shapeId: aArgs.shapeId,
        fromId: aArgs.fromId,
        toId: aArgs.toId,
        x1: shapeInput.x1, y1: shapeInput.y1, x2: shapeInput.x2, y2: shapeInput.y2,
      });

      const output = createShape(shapeInput, doc.records, nextShapeIndex());
      for (const [key, record] of Object.entries(output.records)) {
        doc.records[key] = record;
      }
      break;
    }

    case 'create_frame': {
      const fArgs = args as CreateFrameActionType;

      const existingBounds = getShapeBoundsFromDoc(doc.records);
      const center = getCentroid(existingBounds);
      const pos = findOpenSpace(existingBounds, center, { width: 400, height: 300 });

      const shapeInput: FactoryFrameInput = {
        _type: 'frame',
        shapeId: fArgs.shapeId,
        name: fArgs.name,
        x: fArgs.x ?? pos.x,
        y: fArgs.y ?? pos.y,
        w: fArgs.w ?? 400,
        h: fArgs.h ?? 300,
        color: fArgs.color,
        note: fArgs.note,
      };

      const output = createShape(shapeInput, doc.records, nextShapeIndex());
      for (const [key, record] of Object.entries(output.records)) {
        doc.records[key] = record;
      }
      break;
    }

    case 'update_shape': {
      const { update } = args as DistillerUpdateActionType;
      const id = `shape:${update.shapeId}`;
      const existing = doc.records[id];
      if (existing) {
        if (update.text !== undefined && existing.props) {
          if (existing.type === 'arrow') {
            existing.props.text = update.text;
          } else {
            existing.props.richText = stringToRichText(update.text);
            if (existing.type === 'text') {
              existing.props.text = update.text;
            }
          }
        }
        if (update.x !== undefined) existing.x = update.x;
        if (update.y !== undefined) existing.y = update.y;
        if (update.color !== undefined && existing.props) {
          existing.props.color = update.color;
        }

        // Arrow lifecycle: handle endpoint and binding updates
        const isLine = existing.type === 'arrow' || existing.type === 'line';
        if (isLine && existing.props && (update.x1 !== undefined || update.y1 !== undefined || update.x2 !== undefined || update.y2 !== undefined)) {
          // Convert to global coordinates
          const startX = typeof existing.props.start === 'object' && existing.props.start ? (existing.props.start as Record<string, unknown>).x as number : 0;
          const startY = typeof existing.props.start === 'object' && existing.props.start ? (existing.props.start as Record<string, unknown>).y as number : 0;
          const endX = typeof existing.props.end === 'object' && existing.props.end ? (existing.props.end as Record<string, unknown>).x as number : 0;
          const endY = typeof existing.props.end === 'object' && existing.props.end ? (existing.props.end as Record<string, unknown>).y as number : 0;

          const globalX = (existing.x as number) ?? 0;
          const globalY = (existing.y as number) ?? 0;

          const gx1 = globalX + startX;
          const gy1 = globalY + startY;
          const gx2 = globalX + endX;
          const gy2 = globalY + endY;

          const nx1 = update.x1 !== undefined ? update.x1 : gx1;
          const ny1 = update.y1 !== undefined ? update.y1 : gy1;
          const nx2 = update.x2 !== undefined ? update.x2 : gx2;
          const ny2 = update.y2 !== undefined ? update.y2 : gy2;

          existing.x = Math.min(nx1, nx2);
          existing.y = Math.min(ny1, ny2);
          existing.props.start = { x: nx1 - (existing.x as number), y: ny1 - (existing.y as number) };
          existing.props.end = { x: nx2 - (existing.x as number), y: ny2 - (existing.y as number) };

          logger.debug('Arrow lifecycle: updated endpoints', {
            shapeId: update.shapeId,
            x1: nx1, y1: ny1, x2: nx2, y2: ny2,
          });
        }

        // Arrow lifecycle: handle fromId / toId binding updates
        if (existing.type === 'arrow') {
          if (update.fromId !== undefined) {
            const startKey = `binding:${update.shapeId}:start`;
            if (update.fromId === null) {
              delete doc.records[startKey];
            } else {
              const prefixedFromId = update.fromId.startsWith('shape:') ? update.fromId : `shape:${update.fromId}`;
              doc.records[startKey] = {
                id: startKey,
                typeName: 'binding',
                type: 'arrow',
                fromId: id,
                toId: prefixedFromId,
                props: { normalizedAnchor: { x: 0.5, y: 0.5 }, isExact: false, isPrecise: false, terminal: 'start', snap: 'none' },
                meta: {},
              };
              logger.debug('Arrow lifecycle: updated start binding', { shapeId: update.shapeId, toId: prefixedFromId });
            }
          }

          if (update.toId !== undefined) {
            const endKey = `binding:${update.shapeId}:end`;
            if (update.toId === null) {
              delete doc.records[endKey];
            } else {
              const prefixedToId = update.toId.startsWith('shape:') ? update.toId : `shape:${update.toId}`;
              doc.records[endKey] = {
                id: endKey,
                typeName: 'binding',
                type: 'arrow',
                fromId: id,
                toId: prefixedToId,
                props: { normalizedAnchor: { x: 0.5, y: 0.5 }, isExact: false, isPrecise: false, terminal: 'end', snap: 'none' },
                meta: {},
              };
              logger.debug('Arrow lifecycle: updated end binding', { shapeId: update.shapeId, toId: prefixedToId });
            }
          }
        }
      }
      break;
    }

    case 'delete_shape': {
      const { shapeId } = args as DistillerDeleteActionType;
      const id = `shape:${shapeId}`;
      const existing = doc.records[id];

      // Arrow lifecycle: clean up binding records when deleting an arrow
      if (existing && existing.type === 'arrow') {
        const startKey = `binding:${shapeId}:start`;
        const endKey = `binding:${shapeId}:end`;
        if (doc.records[startKey]) delete doc.records[startKey];
        if (doc.records[endKey]) delete doc.records[endKey];
        logger.debug('Arrow lifecycle: cleaned up bindings on delete', { shapeId, startCleaned: !!doc.records[startKey], endCleaned: !!doc.records[endKey] });
      }

      delete doc.records[id];
      break;
    }
  }
}
