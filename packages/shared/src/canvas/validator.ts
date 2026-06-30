import type { ShapeRecord } from '../schemas/automerge';

export interface ValidationError {
  shapeId: string;
  code: string;
  message: string;
}

export type ValidationWarning = ValidationError;

export interface ValidationResult {
  valid: boolean;
  errors: ValidationError[];
  warnings: ValidationWarning[];
}

const VALID_TYPES = new Set([
  'text', 'note', 'geo', 'arrow', 'line', 'draw', 'image',
  'frame', 'group', 'embed', 'video',
]);

function getString(record: Record<string, unknown>, key: string): string | undefined {
  const v = record[key];
  return typeof v === 'string' ? v : undefined;
}

function getNumber(record: Record<string, unknown>, key: string): number | undefined {
  const v = record[key];
  return typeof v === 'number' ? v : undefined;
}

function hasStringProp(record: ShapeRecord, propKey: string): boolean {
  const props = record.props;
  if (!props || typeof props !== 'object') return false;
  return typeof props[propKey] === 'string' && (props[propKey] as string).length > 0;
}

function hasRichText(record: ShapeRecord): boolean {
  const props = record.props;
  if (!props || typeof props !== 'object') return false;
  const rt = props.richText;
  return rt !== null && typeof rt === 'object' && (rt as Record<string, unknown>).type === 'doc';
}

export function validateBridgeState(shapes: Record<string, ShapeRecord>): ValidationResult {
  const errors: ValidationError[] = [];
  const warnings: ValidationWarning[] = [];
  const seenIds = new Set<string>();

  const entries = Object.entries(shapes);
  if (entries.length === 0) {
    return { valid: true, errors: [], warnings: [] };
  }

  const validShapes: Map<string, ShapeRecord> = new Map();

  for (const [key, value] of entries) {
    if (!value || typeof value !== 'object') {
      errors.push({ shapeId: key, code: 'NOT_OBJECT', message: `Record ${key} is not an object` });
      continue;
    }

    const shape = value;
    const id = getString(shape, 'id') ?? key;

    // tldraw internal record types — not user shapes, skip silently
    if (id === 'document:document' || id === 'page:page') continue;

    // ID uniqueness
    if (seenIds.has(id)) {
      errors.push({ shapeId: id, code: 'DUPLICATE_ID', message: `Duplicate shape ID: ${id}` });
      continue;
    }
    seenIds.add(id);

    // Type validity
    const type = getString(shape, 'type');
    if (!type) {
      errors.push({ shapeId: id, code: 'MISSING_TYPE', message: `Shape ${id} has no type` });
      continue;
    }
    if (!VALID_TYPES.has(type)) {
      errors.push({ shapeId: id, code: 'INVALID_TYPE', message: `Shape ${id} has unknown type: ${type}` });
    }

    // Coordinate validity — skip binding records (they use normalizedAnchor, not x/y)
    if (shape.typeName !== 'binding') {
      const x = getNumber(shape, 'x');
      const y = getNumber(shape, 'y');
      if (x === undefined || y === undefined) {
        errors.push({ shapeId: id, code: 'MISSING_COORDS', message: `Shape ${id} missing x or y coordinates` });
      } else if (!isFinite(x) || !isFinite(y)) {
        errors.push({ shapeId: id, code: 'NAN_COORDS', message: `Shape ${id} has NaN or infinite coordinates` });
      }
    }

    const rotation = getNumber(shape, 'rotation');
    if (rotation !== undefined && !isFinite(rotation)) {
      errors.push({ shapeId: id, code: 'NAN_ROTATION', message: `Shape ${id} has non-finite rotation` });
    }

    // Bounds sanity (skip arrows — they use start/end bindings)
    if (type !== 'arrow' && type !== 'line') {
      const props = shape.props;
      const w = props ? getNumber(props, 'w') : undefined;
      const h = props ? getNumber(props, 'h') : undefined;
      if (w !== undefined && w <= 0) {
        errors.push({ shapeId: id, code: 'NEGATIVE_WIDTH', message: `Shape ${id} has non-positive width: ${w}` });
      }
      if (h !== undefined && h <= 0) {
        errors.push({ shapeId: id, code: 'NEGATIVE_HEIGHT', message: `Shape ${id} has non-positive height: ${h}` });
      }
    }

    // Required props per shape type
    if (type === 'note' || type === 'geo' || type === 'arrow' || type === 'text') {
      if (!hasStringProp(shape, 'labelColor')) {
        warnings.push({ shapeId: id, code: 'MISSING_LABEL_COLOR', message: `Shape ${id} missing labelColor` });
      }
      if (!hasRichText(shape)) {
        warnings.push({ shapeId: id, code: 'MISSING_RICH_TEXT', message: `Shape ${id} missing richText` });
      }
    }

    if (type === 'note' || type === 'geo' || type === 'image') {
      if (!hasStringProp(shape, 'url')) {
        warnings.push({ shapeId: id, code: 'MISSING_URL', message: `Shape ${id} missing url prop` });
      }
    }

    // Arrow bindings
    if (type === 'arrow') {
      const props = shape.props;
      if (props) {
        const startType = getString(props, 'startType');
        const endType = getString(props, 'endType');
        if (startType === 'binding' && !getString(props, 'startBoundShapeId')) {
          errors.push({ shapeId: id, code: 'ORPHANED_BINDING_START', message: `Arrow ${id} has binding start type but no startBoundShapeId` });
        }
        if (endType === 'binding' && !getString(props, 'endBoundShapeId')) {
          errors.push({ shapeId: id, code: 'ORPHANED_BINDING_END', message: `Arrow ${id} has binding end type but no endBoundShapeId` });
        }
      }
    }

    // Parent reference
    const parentId = getString(shape, 'parentId');
    if (parentId && parentId !== 'page:page') {
      validShapes.set(id, shape);
    } else if (parentId !== 'page:page') {
      validShapes.set(id, shape);
    }

    if (parentId && parentId !== 'page:page') {
      const parentExists = parentId === 'page:page' || seenIds.has(parentId);
      if (!parentExists) {
        warnings.push({ shapeId: id, code: 'ORPHANED_PARENT', message: `Shape ${id} parent ${parentId} not found in shape set` });
      }
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
  };
}

export function repairShape(shape: unknown, error: ValidationError): unknown | null {
  if (!shape || typeof shape !== 'object') return null;
  const s = { ...(shape as Record<string, unknown>) };

  switch (error.code) {
    case 'NEGATIVE_WIDTH': {
      const props = (s.props ?? {}) as Record<string, unknown>;
      const w = getNumber(props, 'w');
      if (w !== undefined && w < 0) {
        s.props = { ...props, w: Math.abs(w) };
      }
      return s;
    }
    case 'NEGATIVE_HEIGHT': {
      const props = (s.props ?? {}) as Record<string, unknown>;
      const h = getNumber(props, 'h');
      if (h !== undefined && h < 0) {
        s.props = { ...props, h: Math.abs(h) };
      }
      return s;
    }
    case 'NAN_COORDS': {
      const x = getNumber(s, 'x');
      const y = getNumber(s, 'y');
      if (x !== undefined && !isFinite(x)) s.x = 0;
      if (y !== undefined && !isFinite(y)) s.y = 0;
      return s;
    }
    case 'NAN_ROTATION': {
      const r = getNumber(s, 'rotation');
      if (r !== undefined && !isFinite(r)) s.rotation = 0;
      return s;
    }
    case 'MISSING_LABEL_COLOR': {
      const props = (s.props ?? {}) as Record<string, unknown>;
      s.props = { ...props, labelColor: 'black' };
      return s;
    }
    case 'MISSING_RICH_TEXT': {
      const props = (s.props ?? {}) as Record<string, unknown>;
      const text = typeof props.text === 'string' ? props.text : '';
      s.props = {
        ...props,
        richText: {
          type: 'doc',
          content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
        },
      };
      return s;
    }
    case 'MISSING_URL': {
      const props = (s.props ?? {}) as Record<string, unknown>;
      s.props = { ...props, url: '' };
      return s;
    }
    case 'ORPHANED_BINDING_START': {
      const props = (s.props ?? {}) as Record<string, unknown>;
      s.props = { ...props, startType: undefined, startBoundShapeId: undefined };
      return s;
    }
    case 'ORPHANED_BINDING_END': {
      const props = (s.props ?? {}) as Record<string, unknown>;
      s.props = { ...props, endType: undefined, endBoundShapeId: undefined };
      return s;
    }
    case 'DUPLICATE_ID':
    case 'MISSING_TYPE':
    case 'INVALID_TYPE':
    case 'MISSING_COORDS':
    default:
      return null;
  }
}
