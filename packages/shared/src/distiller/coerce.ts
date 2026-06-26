export type CoercionReason = 'string_to_number' | 'case_normalization' | 'null_string' | 'string_to_object' | 'strip_prefix';

export interface CoercionWarning {
  path: string;
  original: unknown;
  coerced: unknown;
  reason: CoercionReason;
}

export interface CoercionResult {
  coerced: Record<string, unknown>;
  warnings: CoercionWarning[];
  coercedToolName: string;
}

const KNOWN_TOOL_NAMES = new Set([
  'create_shape',
  'create_concept',
  'create_arrow',
  'create_frame',
  'update_shape',
  'delete_shape',
]);

const NUMERIC_FIELDS = new Set([
  'x', 'y', 'w', 'h', 'x1', 'y1', 'x2', 'y2', 'fontSize',
]);

const ENUM_FIELDS = new Set([
  'color', 'anchor', 'fill', '_type',
]);

const NULLABLE_STRING_FIELDS = new Set([
  'fromId', 'toId', 'maxWidth',
]);

const PREFIX_STRIP_FIELDS = new Set([
  'fromId', 'toId',
]);

function isNumericString(val: string): boolean {
  return /^-?\d+(\.\d+)?$/.test(val.trim());
}

function normalizeToolName(name: string): string {
  const lower = name.toLowerCase().replace(/[- ]/g, '_');
  if (KNOWN_TOOL_NAMES.has(lower)) return lower;

  const stripped = lower.replace(/[^a-z0-9_]/g, '');

  if (stripped === 'createshape' || stripped === 'create_shape') return 'create_shape';
  if (stripped === 'createconcept' || stripped === 'create_concept') return 'create_concept';
  if (stripped === 'createarrow' || stripped === 'create_arrow') return 'create_arrow';
  if (stripped === 'createframe' || stripped === 'create_frame') return 'create_frame';
  if (stripped === 'updateshape' || stripped === 'update_shape') return 'update_shape';
  if (stripped === 'deleteshape' || stripped === 'delete_shape') return 'delete_shape';

  return name;
}

function coerceValue(key: string, val: unknown, path: string, warnings: CoercionWarning[]): unknown {
  if (NULLABLE_STRING_FIELDS.has(key) && val === 'null') {
    warnings.push({ path, original: val, coerced: null, reason: 'null_string' });
    return null;
  }

  // LLM may emit fromId/toId with "shape:" prefix; strip it to avoid double-prefixing in the factory
  if (PREFIX_STRIP_FIELDS.has(key) && typeof val === 'string' && val.startsWith('shape:')) {
    const stripped = val.slice(6);
    warnings.push({ path, original: val, coerced: stripped, reason: 'strip_prefix' });
    return stripped;
  }

  if (NUMERIC_FIELDS.has(key) && typeof val === 'string' && isNumericString(val)) {
    const num = Number(val);
    warnings.push({ path, original: val, coerced: num, reason: 'string_to_number' });
    return num;
  }

  if (ENUM_FIELDS.has(key) && typeof val === 'string') {
    const lower = val.toLowerCase();
    if (lower !== val) {
      warnings.push({ path, original: val, coerced: lower, reason: 'case_normalization' });
    }
    return lower;
  }

  if (typeof val === 'object' && val !== null && !Array.isArray(val)) {
    return coerceObject(val as Record<string, unknown>, path, warnings);
  }

  // LLM sometimes JSON-encodes nested objects as strings (e.g., shape: "{\"_type\":...}")
  if (typeof val === 'string' && val.trim().startsWith('{')) {
    try {
      const parsed = JSON.parse(val);
      if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
        warnings.push({ path, original: val.slice(0, 80) + (val.length > 80 ? '…' : ''), coerced: '(object)', reason: 'string_to_object' });
        return coerceObject(parsed as Record<string, unknown>, path, warnings);
      }
    } catch {
      // Not valid JSON — pass through as-is
    }
  }

  return val;
}

function coerceObject(
  obj: Record<string, unknown>,
  parentPath: string,
  warnings: CoercionWarning[]
): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(obj)) {
    const fieldPath = parentPath ? `${parentPath}.${key}` : key;
    result[key] = coerceValue(key, val, fieldPath, warnings);
  }
  return result;
}

export function coerceDistillerArgs(
  toolName: string,
  args: Record<string, unknown>
): CoercionResult {
  const warnings: CoercionWarning[] = [];
  const coercedToolName = normalizeToolName(toolName);

  if (coercedToolName !== toolName) {
    warnings.push({
      path: 'toolName',
      original: toolName,
      coerced: coercedToolName,
      reason: 'case_normalization',
    });
  }

  const coerced = coerceObject(args, '', warnings);

  return { coerced, warnings, coercedToolName };
}
