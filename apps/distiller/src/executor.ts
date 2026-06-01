import { WhiteboardDoc } from '@caroline/shared/schemas/automerge';
import type { ShapeRecord } from '@caroline/shared/schemas/automerge';

/**
 * (Legacy) Executes a tool call from the LLM and applies it to the Automerge document.
 */
export function executeToolCall(
  doc: WhiteboardDoc,
  name: string,
  args: Record<string, unknown>
): void {
  
  switch (name) {
    case 'create_node': {
      const id = `shape:${Math.random().toString(36).substr(2, 9)}`;
      doc.records[id] = {
        id,
        typeName: 'shape',
        type: 'text',
        x: (args.x as number) ?? 100,
        y: (args.y as number) ?? 100,
        props: {
          text: args.text,
        }
      } as ShapeRecord;
      break;
    }

    case 'update_node': {
      const shape = doc.records[args.id as string];
      if (shape && shape.typeName === 'shape') {
        if (args.text) shape.props!.text = args.text;
      }
      break;
    }

    case 'link_nodes': {
      const id = `shape:${Math.random().toString(36).substr(2, 9)}`;
      doc.records[id] = {
        id,
        typeName: 'shape',
        type: 'arrow',
        props: {
          start: { type: 'binding', boundShapeId: args.fromId },
          end: { type: 'binding', boundShapeId: args.toId },
          text: args.label || ''
        }
      } as ShapeRecord;
      break;
    }

    case 'group_elements': {
      const id = `shape:${Math.random().toString(36).substr(2, 9)}`;
      doc.records[id] = {
        id,
        typeName: 'shape',
        type: 'frame',
        props: {
          name: args.title
        }
      } as ShapeRecord;
      // Reparent children
      for (const childId of (args.ids as string[])) {
        const child = doc.records[childId];
        if (child) child.parentId = id;
      }
      break;
    }
  }
}
