import type { ShapeRecord } from '../schemas/automerge';

export interface DedupResult {
  isDuplicate: boolean;
  existingShapeId?: string;
  similarity: number;
}

function tokenize(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter(w => w.length > 0)
  );
}

function jaccard(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 && b.size === 0) return 0;
  let intersection = 0;
  for (const item of a) {
    if (b.has(item)) intersection++;
  }
  const union = a.size + b.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

/**
 * Checks if a new shape's text is a near-duplicate of any existing shape.
 * Scans all shape:* records (excluding frames) for text similarity.
 * Uses Jaccard word-overlap with a default threshold of 0.6.
 * For arrow shapes, dedup is on (text, fromId, toId) triple equality.
 */
export function hasNearDuplicate(
  records: Record<string, ShapeRecord>,
  newText: string,
  threshold: number = 0.6,
): DedupResult {
  if (!newText || newText.trim().length === 0) {
    return { isDuplicate: false, similarity: 0 };
  }

  const newTokens = tokenize(newText);
  if (newTokens.size === 0) {
    return { isDuplicate: false, similarity: 0 };
  }

  let bestSimilarity = 0;
  let bestShapeId: string | undefined;

  for (const [key, record] of Object.entries(records)) {
    if (!key.startsWith('shape:')) continue;
    if (record.typeName !== 'shape') continue;
    // Skip frames — they don't have content text to match
    if (record.type === 'frame') continue;

    const existingText = (record.props?.text as string) || '';
    if (!existingText || existingText.trim().length === 0) continue;

    const existingTokens = tokenize(existingText);
    if (existingTokens.size === 0) continue;

    const sim = jaccard(newTokens, existingTokens);
    if (sim > bestSimilarity) {
      bestSimilarity = sim;
      bestShapeId = key;
    }
  }

  if (bestSimilarity >= threshold && bestShapeId) {
    return { isDuplicate: true, existingShapeId: bestShapeId, similarity: bestSimilarity };
  }

  return { isDuplicate: false, similarity: bestSimilarity };
}

/**
 * Checks if a new arrow shape is a duplicate of an existing arrow.
 * Dedup is on (text, fromId, toId) triple equality — exact match only.
 */
export function isArrowDuplicate(
  records: Record<string, ShapeRecord>,
  text: string,
  fromId: string | null,
  toId: string | null,
): DedupResult {
  for (const [key, record] of Object.entries(records)) {
    if (!key.startsWith('shape:')) continue;
    if (record.type !== 'arrow') continue;

    const existingText = (record.props?.text as string) || '';
    const existingFrom = (record.props?.fromId as string) || null;
    const existingTo = (record.props?.toId as string) || null;

    if (existingText === text && existingFrom === fromId && existingTo === toId) {
      return { isDuplicate: true, existingShapeId: key, similarity: 1.0 };
    }
  }
  return { isDuplicate: false, similarity: 0 };
}
