import type { WhiteboardDoc, ShapeRecord } from '../schemas/automerge';

function stripPrefix(id: string): string {
  const colonIdx = id.indexOf(':');
  return colonIdx === -1 ? id : id.slice(colonIdx + 1);
}

interface ArrowConnection {
  from?: string;
  to?: string;
}

interface ConnectionIndex {
  [arrowId: string]: ArrowConnection;
}

function buildConnectionIndex(records: Record<string, ShapeRecord>): ConnectionIndex {
  const index: ConnectionIndex = {};

  for (const record of Object.values(records)) {
    if (record.typeName !== 'binding') continue;

    const arrowId = record['fromId'] as string | undefined;
    const targetId = record['toId'] as string | undefined;
    const props = record.props;
    const terminal = props?.terminal as string | undefined;

    if (!arrowId || !targetId) continue;

    if (!index[arrowId]) {
      index[arrowId] = {};
    }

    if (terminal === 'start') {
      index[arrowId].from = targetId;
    } else if (terminal === 'end') {
      index[arrowId].to = targetId;
    }
  }

  return index;
}

function renderShapeLine(
  shapeId: string,
  shape: ShapeRecord,
  connectionIndex: ConnectionIndex,
  records: Record<string, ShapeRecord>
): string {
  const cleanId = stripPrefix(shapeId);

  if (shape.type === 'arrow') {
    const connections = connectionIndex[shapeId];
    const arrowText = (shape.props?.text as string) || '';

    if (!connections || (!connections.from && !connections.to)) {
      const label = arrowText ? ` "${arrowText}"` : '';
      return `- [${cleanId}] arrow (unconnected)${label}`;
    }

    let fromDisplay = connections.from ? stripPrefix(connections.from) : '?';
    let toDisplay = connections.to ? stripPrefix(connections.to) : '?';

    if (connections.from) {
      const fromRecord = records[connections.from];
      if (fromRecord) {
        const fromType = fromRecord.type || 'shape';
        fromDisplay = `[${fromDisplay}] (${fromType})`;
      }
    }

    if (connections.to) {
      const toRecord = records[connections.to];
      if (toRecord) {
        const toType = toRecord.type || 'shape';
        toDisplay = `[${toDisplay}] (${toType})`;
      }
    }

    const label = arrowText ? ` ("${arrowText}")` : '';
    return `- [${cleanId}] arrow: ${fromDisplay} → ${toDisplay}${label}`;
  }

  const itemText = (shape.props?.text as string) || '';
  return `- [${cleanId}] ${shape.type || 'shape'}: "${itemText}"`;
}

export function serializeWhiteboard(doc: WhiteboardDoc): string {
  const lines: string[] = ['## Current Whiteboard State'];

  if (!doc || !doc.records) {
    lines.push('_The whiteboard is currently empty._');
    return lines.join('\n');
  }

  const records = doc.records;

  const connectionIndex = buildConnectionIndex(records);

  const entries = Object.entries(records);
  const shapes = entries
    .filter(([, r]) => r.typeName === 'shape')
    .map(([id, shape]) => ({ id, shape }));

  if (shapes.length === 0) {
    lines.push('_The whiteboard is currently empty._');
    return lines.join('\n');
  }

  const frames = shapes.filter(({ shape }) => shape.type === 'frame');
  const items = shapes.filter(({ shape }) => shape.type !== 'frame');

  for (const { id, shape: frame } of frames) {
    const frameName = (frame.props?.name as string) || '';
    lines.push(`### Frame: ${frameName || stripPrefix(id)}`);

    const children = items.filter(({ shape }) => shape.parentId === id);
    for (const { id: childId, shape: child } of children) {
      lines.push(renderShapeLine(childId, child, connectionIndex, records));
    }
  }

  const orphanedItems = items.filter(({ shape }) => {
    if (!shape.parentId || shape.parentId === 'page:page') return true;
    const parent = records[shape.parentId];
    return !parent || parent.type !== 'frame';
  });

  if (orphanedItems.length > 0) {
    lines.push('### Uncategorized Items');
    for (const { id, shape: item } of orphanedItems) {
      lines.push(renderShapeLine(id, item, connectionIndex, records));
    }
  }

  return lines.join('\n');
}
