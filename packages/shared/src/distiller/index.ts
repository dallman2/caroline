import { z } from 'zod';
import type { OpenAI } from 'openai';
import type { WhiteboardDoc } from '../schemas/automerge';
import {
  DistillerUpdateAction,
  DistillerDeleteAction,
  type DistillerUpdateActionType,
  type DistillerDeleteActionType,
} from './DistillerShapeSchema';
import { coerceDistillerArgs, type CoercionWarning } from './coerce';
import { createShape, FactoryCreateActionSchema, WHITEBOARD_FACTORY_TOOLS } from './factories';
import type { FactoryCreateActionType } from './factories';
import type { FactoryShapeInput } from './factories/types';
import { stringToRichText } from './factories/rich-text';
import { findOpenSpace, getCentroid, getShapeBoundsFromDoc } from '../canvas/placement';

export { FactoryCreateActionSchema as DistillerCreateAction };
export type { FactoryCreateActionType as DistillerCreateActionType };
export {
  DistillerUpdateAction,
  DistillerDeleteAction,
  type DistillerUpdateActionType,
  type DistillerDeleteActionType,
};

export { coerceDistillerArgs, type CoercionWarning, type CoercionResult } from './coerce';

export type ValidatedToolCall =
  | { success: true; name: 'create_shape'; data: FactoryCreateActionType; warnings?: CoercionWarning[] }
  | { success: true; name: 'update_shape'; data: DistillerUpdateActionType; warnings?: CoercionWarning[] }
  | { success: true; name: 'delete_shape'; data: DistillerDeleteActionType; warnings?: CoercionWarning[] }
  | { success: false; error?: string };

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

/**
 * Tool Executor: Maps validated distiller actions to Automerge document changes.
 * Shape creation is delegated to deterministic factory functions.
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
      const { shape } = args as { shape: Record<string, unknown> };
      const rawShape = shape as Record<string, unknown>;

      const existingBounds = getShapeBoundsFromDoc(doc.records);
      const center = getCentroid(existingBounds);

      const shapeType = (rawShape._type ?? rawShape.type) as string | undefined;
      let preferredW = 200;
      let preferredH = 100;
      if (shapeType === 'note') { preferredW = 200; preferredH = 160; }
      else if (shapeType === 'geo' || shapeType === 'rectangle' || shapeType === 'ellipse') { preferredW = 200; preferredH = 200; }
      else if (shapeType === 'arrow' || shapeType === 'line') { preferredW = 100; preferredH = 50; }

      const pos = findOpenSpace(existingBounds, center, { width: preferredW, height: preferredH });

      if (shapeType === 'arrow' || shapeType === 'line') {
        rawShape.x1 = pos.x;
        rawShape.y1 = pos.y;
        rawShape.x2 = pos.x + preferredW;
        rawShape.y2 = pos.y;
      } else {
        rawShape.x = pos.x;
        rawShape.y = pos.y;
      }

      const output = createShape(shape as unknown as FactoryShapeInput);
      for (const [key, record] of Object.entries(output.records)) {
        doc.records[key] = record;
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
