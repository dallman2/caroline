import { WhiteboardDoc } from '@caroline/shared/schemas/automerge';

/**
 * Executes a tool call from the LLM and applies it to the Automerge document.
 * This is a pure-function-like mapper that returns the logic for the change.
 */
export function executeToolCall(
  doc: WhiteboardDoc,
  name: string,
  args: Record<string, unknown>
): void {
  // Note: In a real implementation, this would use automerge.change()
  // For now, we are defining the structural transformations.
  
  switch (name) {
    case 'create_node': {
      const id = `shape:${Math.random().toString(36).substr(2, 9)}`;
      doc.records[id] = {
        id,
        typeName: 'shape',
        type: 'text', // Mapping generic 'node' to tldraw 'text' for now
        x: args.x ?? 100,
        y: args.y ?? 100,
        props: {
          text: args.text,
          // Map category to color or other props if needed
        }
      };
      break;
    }

    case 'update_node': {
      const shape = doc.records[args.id as string] as Record<string, unknown>;
      if (shape && shape.typeName === 'shape') {
        const props = shape.props as Record<string, unknown>;
        if (args.text) props.text = args.text;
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
      };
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
      };
      // Reparent children
      for (const childId of (args.ids as string[])) {
        const child = doc.records[childId] as Record<string, unknown>;
        if (child) child.parentId = id;
      }
      break;
    }
  }
}
