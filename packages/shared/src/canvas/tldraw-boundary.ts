import type { TLRecord } from 'tldraw';
import type { ShapeRecord } from '../schemas/automerge';

/**
 * Converts an Automerge ShapeRecord into a tldraw-compatible record by
 * stripping internal-only props and applying type-specific defaults that
 * tldraw v3 requires but the distiller factories may omit.
 *
 * This is the sole tldraw↔Automerge prop-normalization boundary.
 * All prop mutation previously in useLobbyStore.ts lives here.
 */
export function toTLRecord(shape: ShapeRecord): TLRecord {
  const cleaned = structuredClone(shape);

  if (cleaned.props && typeof cleaned.props === 'object') {
    const p = cleaned.props;
    const shapeType = cleaned.type;
    const typeName = cleaned.typeName;

    if (shapeType === 'text') {
      delete p.labelColor;
    }
    if ('textAlign' in p && !p.textAlign) {
      p.textAlign = 'middle';
    }
    // tldraw v3 schema compliance (shape records only, not bindings)
    if (typeName === 'shape' && shapeType === 'geo') {
      delete p.fontSizeAdjustment;
    }
    if (typeName === 'shape' && shapeType === 'arrow') {
      delete p.richText;
      delete p.fontSizeAdjustment;
      if (!('kind' in p)) p.kind = 'arc';
      if (!('text' in p)) p.text = '';
      if (!('labelPosition' in p)) p.labelPosition = 0.5;
      if (!('elbowMidPoint' in p)) p.elbowMidPoint = 0.5;
    }
  }

  // tldraw v3 binding compliance: ensure snap prop exists
  if (cleaned.typeName === 'binding' && cleaned.props && typeof cleaned.props === 'object') {
    if (!('snap' in cleaned.props)) cleaned.props.snap = 'none';
  }

  // tldraw↔Automerge boundary — sole sanctioned escape hatch
  return cleaned as unknown as TLRecord;
}

/**
 * Converts a tldraw record into an Automerge ShapeRecord for persistence.
 *
 * tldraw↔Automerge boundary — incompatible index signatures.
 * Sole sanctioned escape-hatch site for the Automerge direction.
 */
export function fromTLRecord(record: TLRecord): ShapeRecord {
  // tldraw↔Automerge boundary — sole sanctioned escape hatch
  return structuredClone(record) as unknown as ShapeRecord;
}
