/**
 * RFC 3550 RTP Header Parser
 *
 * Correctly handles:
 * - Fixed 12-byte header
 * - Variable CSRC list (0-15 entries, 4 bytes each)
 * - Extension headers (when X bit is set): 4-byte header + variable data
 * - Padding (when P bit is set): last byte indicates padding length
 */

export interface RtpParseResult {
  payloadOffset: number;
  paddingLength: number;
  payloadType: number;
  sequenceNumber: number;
  timestamp: number;
  ssrc: number;
  marker: boolean;
  hasExtension: boolean;
  csrcCount: number;
}

export type RtpParseError =
  | 'too_short'
  | 'bad_version'
  | 'bad_extension'
  | 'bad_padding'
  | 'empty_payload';

export function parseRtpHeader(
  msg: Buffer
): { ok: true; result: RtpParseResult } | { ok: false; error: RtpParseError } {
  // Minimum RTP header is 12 bytes
  if (msg.length < 12) {
    return { ok: false, error: 'too_short' };
  }

  const version = (msg[0]! >> 6) & 0x03;
  if (version !== 2) {
    return { ok: false, error: 'bad_version' };
  }

  const padding = (msg[0]! >> 5) & 0x01;
  const extensionBit = (msg[0]! >> 4) & 0x01;
  const csrcCount = msg[0]! & 0x0f;
  const marker = !!(msg[1]! & 0x80);
  const payloadType = msg[1]! & 0x7f;
  const sequenceNumber = msg.readUInt16BE(2);
  const timestamp = msg.readUInt32BE(4);
  const ssrc = msg.readUInt32BE(8);

  let offset = 12 + csrcCount * 4;

  // Verify packet is long enough for fixed header + CSRC list
  if (offset > msg.length) {
    return { ok: false, error: 'too_short' };
  }

  // RFC 3550 Section 5.3.1: Header Extension
  // When the X bit is set, a variable-length extension follows the CSRC list.
  // Format: 2-byte profile-specific ID + 2-byte length (in 32-bit words) + extension data
  if (extensionBit) {
    if (offset + 4 > msg.length) {
      return { ok: false, error: 'bad_extension' };
    }
    const extensionLengthWords = msg.readUInt16BE(offset + 2);
    const extensionTotalBytes = 4 + extensionLengthWords * 4;

    if (offset + extensionTotalBytes > msg.length) {
      return { ok: false, error: 'bad_extension' };
    }

    offset += extensionTotalBytes;
  }

  // RFC 3550 Section 5.1: Padding
  // When the P bit is set, the last byte of the packet indicates the total
  // number of padding bytes (including itself). Must be >= 1.
  let paddingLength = 0;
  if (padding) {
    paddingLength = msg[msg.length - 1]!;
    if (paddingLength === 0 || offset + paddingLength > msg.length) {
      return { ok: false, error: 'bad_padding' };
    }
  }

  // Verify there's actually payload data remaining
  if (offset >= msg.length - paddingLength) {
    return { ok: false, error: 'empty_payload' };
  }

  return {
    ok: true,
    result: {
      payloadOffset: offset,
      paddingLength,
      payloadType,
      sequenceNumber,
      timestamp,
      ssrc,
      marker,
      hasExtension: !!extensionBit,
      csrcCount,
    },
  };
}
