import { WhiteboardDoc } from '@caroline/shared/schemas/automerge';
import type { TLShape } from 'tldraw';
import type { ShapeRecord } from '@caroline/shared/schemas/automerge';

/**
 * Serializes the whiteboard state into a compact, agent-friendly Markdown format.
 * This helps the LLM understand the current "spatial" state of the document.
 */
export function serializeWhiteboard(doc: WhiteboardDoc): string {
  const lines: string[] = ['## Current Whiteboard State'];

  if (!doc || !doc.records) {
    lines.push('_The whiteboard is currently empty._');
    return lines.join('\n');
  }

  const records = doc.records;
  const entries = Object.entries(records);
  const shapes = entries
    .filter(([, r]) => (r as ShapeRecord).typeName === 'shape')
    .map(([id, r]) => ({ id, shape: r as unknown as TLShape }));
  
  if (shapes.length === 0) {
    lines.push('_The whiteboard is currently empty._');
    return lines.join('\n');
  }

  // Group shapes by their "parent" (for frames/groups) if available
  const frames = shapes.filter(({ shape }) => shape.type === 'frame');
  const items = shapes.filter(({ shape }) => shape.type !== 'frame');

  for (const { id, shape: frame } of frames) {
    const frameName = (frame.props as Record<string, unknown>).name as string | undefined;
    lines.push(`### Frame: ${frameName || id}`);
    
    const children = items.filter(({ shape }) => shape.parentId === id);
    for (const { id: childId, shape: child } of children) {
      const childText = (child.props as Record<string, unknown>).text as string | undefined;
      lines.push(`- [${childId}] ${child.type}: "${childText || ''}"`);
    }
  }

  const orphanedItems = items.filter(({ shape }) => {
    if (!shape.parentId || shape.parentId === 'page:page') return true;
    const parent = records[shape.parentId] as unknown as TLShape | undefined;
    return !parent || parent.type !== 'frame';
  });

  if (orphanedItems.length > 0) {
    lines.push('### Uncategorized Items');
    for (const { id, shape: item } of orphanedItems) {
      const itemText = (item.props as Record<string, unknown>).text as string | undefined;
      lines.push(`- [${id}] ${item.type}: "${itemText || ''}"`);
    }
  }

  return lines.join('\n');
}
