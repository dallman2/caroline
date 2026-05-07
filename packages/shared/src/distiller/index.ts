import type { OpenAI } from 'openai';
import type { WhiteboardDoc } from '../schemas/automerge';
import { 
  CreateAction, 
  UpdateAction, 
  DeleteAction
} from '../tldraw-agent';

// Restore legacy exports as aliases to maintain backward compatibility with the sync service
export type CreateNodeArgs = CreateAction;
export type UpdateNodeArgs = UpdateAction;
export type LinkNodesArgs = any;
export type GroupElementsArgs = any;

export const DistillerToolName = {
  CREATE_NODE: 'create_shape',
  UPDATE_NODE: 'update_shape',
  LINK_NODES: 'link_nodes',
  GROUP_ELEMENTS: 'group_elements',
} as const;

/**
 * Definitions for the tools the LLM can use to manipulate the whiteboard.
 * These now align with the official TLDraw Agent Template schemas.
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
              _type: { type: 'string', enum: ['text', 'rectangle', 'ellipse', 'triangle', 'arrow', 'line', 'note'] },
              x: { type: 'number' },
              y: { type: 'number' },
              text: { type: 'string', description: 'Text content for text, note, or geo shapes.' },
              color: { type: 'string', enum: ['black', 'red', 'blue', 'green', 'orange', 'violet', 'grey'] },
              anchor: { type: 'string', enum: ['top-left', 'center', 'bottom-right'], default: 'center' },
              note: { type: 'string', description: 'Internal note or metadata for the shape.' },
              shapeId: { type: 'string', description: 'A unique identifier for the shape (without prefix).' }
            },
            required: ['_type', 'x', 'y', 'shapeId']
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
      description: 'Updates an existing shape.',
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
              color: { type: 'string' }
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
 * Sanity Layer: Validates LLM-emitted tool calls using ported official schemas.
 */
export function validateToolCall(name: string, args: Record<string, unknown>): boolean {
  try {
    switch (name) {
      case 'create_shape':
        return CreateAction.safeParse({ _type: 'create', ...args }).success;
      case 'update_shape':
        return UpdateAction.safeParse({ _type: 'update', ...args }).success;
      case 'delete_shape':
        return DeleteAction.safeParse({ _type: 'delete', ...args }).success;
      default:
        // Temporary support for legacy tool names during transition if needed
        return false;
    }
  } catch {
    return false;
  }
}

/**
 * Tool Executor: Maps official Agent actions to Automerge document changes.
 */
export function applyToolCall(
  doc: WhiteboardDoc, 
  name: string, 
  args: any
): void {
  if (!doc) return;
  if (!doc.records) {
    doc.records = {};
  }

  switch (name) {
    case 'create_shape': {
      const { shape: focusedShape } = args as any;
      const id = `shape:${focusedShape.shapeId || Math.random().toString(36).substr(2, 9)}`;
      
      const shape: any = {
        id,
        typeName: 'shape',
        type: focusedShape._type,
        x: (focusedShape as any).x ?? 100,
        y: (focusedShape as any).y ?? 100,
        rotation: 0,
        index: 'a1',
        parentId: 'page:page',
        isLocked: false,
        opacity: 1,
        meta: {
          note: (focusedShape as any).note || ''
        },
        props: {
          color: (focusedShape as any).color || 'black',
        }
      };

      if (focusedShape._type === 'text') {
        const text = (focusedShape as any).text || '';
        shape.props = {
          ...shape.props,
          text,
          font: 'draw',
          textAlign: 'middle',
          autoSize: true,
          scale: 1,
          w: 200,
        };
      } else if (focusedShape._type === 'note') {
        const text = (focusedShape as any).text || '';
        shape.props = {
          ...shape.props,
          text,
          font: 'draw',
          textAlign: 'middle',
          growY: 0,
          fontSize: 'm',
          w: 200,
          h: 200,
        };
      } else if (focusedShape._type === 'geo') {
         shape.props = {
           ...shape.props,
           geo: 'rectangle',
           w: (focusedShape as any).w || 100,
           h: (focusedShape as any).h || 100,
         };
      }

      doc.records[id] = shape;
      break;
    }

    case 'update_shape': {
      const { update } = args as any;
      const id = `shape:${update.shapeId}`;
      const existing = doc.records[id] as any;
      if (existing) {
         if (update.text !== undefined && (existing.type === 'text' || existing.type === 'note')) {
            existing.props.text = update.text;
         }
         if (update.x !== undefined) existing.x = update.x;
         if (update.y !== undefined) existing.y = update.y;
         if (update.color !== undefined) existing.props.color = update.color;
      }
      break;
    }

    case 'delete_shape': {
      const { shapeId } = args as any;
      const id = `shape:${shapeId}`;
      delete doc.records[id];
      break;
    }
  }
}
