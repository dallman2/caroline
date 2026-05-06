import { describe, it, expect } from 'vitest';
import { parseRtpHeader } from './rtp-parser';

/**
 * Helper: build a minimal RTP v2 header buffer.
 *
 * RTP fixed header (12 bytes):
 *   Byte 0: V=2 | P | X | CC
 *   Byte 1: M | PT
 *   Bytes 2-3: sequence number
 *   Bytes 4-7: timestamp
 *   Bytes 8-11: SSRC
 */
function buildRtpPacket(opts: {
  padding?: boolean;
  extension?: boolean;
  csrcCount?: number;
  payloadType?: number;
  marker?: boolean;
  csrcList?: number[];
  extensionProfile?: number;
  extensionData?: Buffer;
  payload: Buffer;
  paddingBytes?: number;
}): Buffer {
  const cc = opts.csrcCount ?? opts.csrcList?.length ?? 0;
  const P = opts.padding ? 1 : 0;
  const X = opts.extension ? 1 : 0;

  const byte0 = (2 << 6) | (P << 5) | (X << 4) | (cc & 0x0f);
  const byte1 = ((opts.marker ? 1 : 0) << 7) | ((opts.payloadType ?? 111) & 0x7f);

  const header = Buffer.alloc(12);
  header[0] = byte0;
  header[1] = byte1;
  header.writeUInt16BE(1234, 2); // seq
  header.writeUInt32BE(48000, 4); // timestamp
  header.writeUInt32BE(0xdeadbeef, 8); // ssrc

  const parts: Buffer[] = [header];

  // CSRC list
  if (opts.csrcList) {
    for (const csrc of opts.csrcList) {
      const b = Buffer.alloc(4);
      b.writeUInt32BE(csrc, 0);
      parts.push(b);
    }
  } else if (cc > 0) {
    parts.push(Buffer.alloc(cc * 4)); // zeroed CSRCs
  }

  // Extension header
  if (opts.extension) {
    const extData = opts.extensionData ?? Buffer.alloc(0);
    // Pad extension data to 4-byte boundary
    const paddedLen = Math.ceil(extData.length / 4) * 4;
    const extHeader = Buffer.alloc(4);
    extHeader.writeUInt16BE(opts.extensionProfile ?? 0xbede, 0);
    extHeader.writeUInt16BE(paddedLen / 4, 2); // length in 32-bit words
    parts.push(extHeader);
    if (paddedLen > 0) {
      const padded = Buffer.alloc(paddedLen);
      extData.copy(padded);
      parts.push(padded);
    }
  }

  // Payload
  parts.push(opts.payload);

  // Padding
  if (opts.padding && opts.paddingBytes && opts.paddingBytes > 0) {
    const pad = Buffer.alloc(opts.paddingBytes);
    pad[opts.paddingBytes - 1] = opts.paddingBytes; // last byte = count
    parts.push(pad);
  }

  return Buffer.concat(parts);
}

describe('parseRtpHeader', () => {
  it('parses a minimal RTP packet (no extension, no CSRC, no padding)', () => {
    const payload = Buffer.from([0x78, 0x01, 0x02, 0x03]);
    const pkt = buildRtpPacket({ payload });

    const r = parseRtpHeader(pkt);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.result.payloadOffset).toBe(12);
    expect(r.result.paddingLength).toBe(0);
    expect(r.result.payloadType).toBe(111);
    expect(r.result.ssrc).toBe(0xdeadbeef);
    expect(r.result.hasExtension).toBe(false);
    expect(r.result.csrcCount).toBe(0);

    // Verify payload bytes match
    expect(pkt.slice(r.result.payloadOffset).toString('hex')).toBe(
      payload.toString('hex')
    );
  });

  it('parses a packet with 2 CSRC entries', () => {
    const payload = Buffer.from([0x78, 0xaa, 0xbb]);
    const pkt = buildRtpPacket({
      csrcList: [0x11111111, 0x22222222],
      payload,
    });

    const r = parseRtpHeader(pkt);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    // 12 + 2*4 = 20
    expect(r.result.payloadOffset).toBe(20);
    expect(r.result.csrcCount).toBe(2);

    expect(pkt.slice(r.result.payloadOffset).toString('hex')).toBe(
      payload.toString('hex')
    );
  });

  it('parses a packet with extension header (no CSRC)', () => {
    const payload = Buffer.from([0x78, 0x01]);
    const extData = Buffer.from([0x01, 0x02, 0x03, 0x04, 0x05, 0x06, 0x07, 0x08]);
    const pkt = buildRtpPacket({
      extension: true,
      extensionData: extData,
      payload,
    });

    const r = parseRtpHeader(pkt);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    // 12 (fixed) + 0 (CSRC) + 4 (ext header) + 8 (ext data, 2 words) = 24
    expect(r.result.payloadOffset).toBe(24);
    expect(r.result.hasExtension).toBe(true);

    expect(pkt.slice(r.result.payloadOffset).toString('hex')).toBe(
      payload.toString('hex')
    );
  });

  it('parses a packet with extension header of 0 length', () => {
    const payload = Buffer.from([0x78, 0x01, 0x02]);
    const pkt = buildRtpPacket({
      extension: true,
      extensionData: Buffer.alloc(0),
      payload,
    });

    const r = parseRtpHeader(pkt);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    // 12 + 0 + 4 (ext header with 0 words) = 16
    expect(r.result.payloadOffset).toBe(16);
  });

  it('parses a packet with large extension (5 words = 20 bytes)', () => {
    const payload = Buffer.from([0x68, 0xff]);
    const extData = Buffer.alloc(20); // 5 words
    extData.fill(0xab);
    const pkt = buildRtpPacket({
      extension: true,
      extensionData: extData,
      payload,
    });

    const r = parseRtpHeader(pkt);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    // 12 + 0 + 4 + 20 = 36
    expect(r.result.payloadOffset).toBe(36);

    expect(pkt.slice(r.result.payloadOffset).toString('hex')).toBe(
      payload.toString('hex')
    );
  });

  it('parses a packet with CSRC + extension + padding', () => {
    const payload = Buffer.from([0x78, 0x01, 0x02, 0x03, 0x04, 0x05]);
    const extData = Buffer.from([0xaa, 0xbb, 0xcc, 0xdd]); // 1 word
    const pkt = buildRtpPacket({
      csrcList: [0x33333333],
      extension: true,
      extensionData: extData,
      padding: true,
      paddingBytes: 4,
      payload,
    });

    const r = parseRtpHeader(pkt);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    // 12 + 4 (1 CSRC) + 4 (ext header) + 4 (ext data) = 24
    expect(r.result.payloadOffset).toBe(24);
    expect(r.result.paddingLength).toBe(4);
    expect(r.result.csrcCount).toBe(1);
    expect(r.result.hasExtension).toBe(true);

    const extractedPayload = pkt.slice(
      r.result.payloadOffset,
      pkt.length - r.result.paddingLength
    );
    expect(extractedPayload.toString('hex')).toBe(payload.toString('hex'));
  });

  it('parses marker bit correctly', () => {
    const payload = Buffer.from([0x78]);
    const pkt = buildRtpPacket({ marker: true, payload });

    const r = parseRtpHeader(pkt);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.result.marker).toBe(true);
  });

  // --- Error cases ---

  it('rejects packets shorter than 12 bytes', () => {
    const r = parseRtpHeader(Buffer.alloc(11));
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error).toBe('too_short');
  });

  it('rejects non-RTPv2 packets', () => {
    const pkt = buildRtpPacket({ payload: Buffer.from([0x78]) });
    pkt[0] = (1 << 6) | (pkt[0]! & 0x3f); // version = 1
    const r = parseRtpHeader(pkt);

    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error).toBe('bad_version');
  });

  it('rejects packet where CSRC extends past buffer', () => {
    const pkt = Buffer.alloc(14); // 12 header + 2 bytes (not enough for 1 CSRC)
    pkt[0] = (2 << 6) | 1; // v=2, cc=1 → needs 16 bytes min
    pkt[1] = 111;
    const r = parseRtpHeader(pkt);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error).toBe('too_short');
  });

  it('rejects packet where extension header extends past buffer', () => {
    // X bit set, but packet too short for 4-byte extension header
    const pkt = Buffer.alloc(13);
    pkt[0] = (2 << 6) | (1 << 4); // v=2, X=1
    pkt[1] = 111;
    const r = parseRtpHeader(pkt);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error).toBe('bad_extension');
  });

  it('rejects packet where extension data extends past buffer', () => {
    // Extension says 10 words (40 bytes) but packet only has room for 4
    const pkt = Buffer.alloc(12 + 4 + 4); // header + ext header + 1 word
    pkt[0] = (2 << 6) | (1 << 4); // v=2, X=1
    pkt[1] = 111;
    // Extension header at offset 12
    pkt.writeUInt16BE(0xbede, 12); // profile
    pkt.writeUInt16BE(10, 14); // length = 10 words (40 bytes) — way too big
    const r = parseRtpHeader(pkt);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error).toBe('bad_extension');
  });

  it('rejects packet with 0 padding length byte', () => {
    const pkt = buildRtpPacket({ padding: true, paddingBytes: 1, payload: Buffer.from([0x78]) });
    // Overwrite the last byte (padding count) to 0 — invalid per RFC
    pkt[pkt.length - 1] = 0;
    const r = parseRtpHeader(pkt);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error).toBe('bad_padding');
  });

  it('rejects packet with padding length exceeding available data', () => {
    const pkt = buildRtpPacket({ padding: true, paddingBytes: 2, payload: Buffer.from([0x78]) });
    // Overwrite padding count to 200 — exceeds packet
    pkt[pkt.length - 1] = 200;
    const r = parseRtpHeader(pkt);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error).toBe('bad_padding');
  });

  it('rejects packet with no payload remaining (header only)', () => {
    // Build packet where offset == length (no payload)
    const header = Buffer.alloc(12);
    header[0] = (2 << 6); // v=2, no flags, cc=0
    header[1] = 111;
    const r = parseRtpHeader(header);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error).toBe('empty_payload');
  });

  // --- Realistic mediasoup packet simulation ---

  it('handles a realistic mediasoup packet with one-byte header extension (0xBEDE)', () => {
    // Simulates what mediasoup typically sends:
    // 12-byte fixed header + 4-byte ext header + 16 bytes ext data (4 words) + Opus payload
    const payload = Buffer.from([0x78, 0x01, 0x02, 0x03, 0x04]);

    const extData = Buffer.alloc(16);
    // Simulate typical mediasoup extensions (audio level, mid, etc.)
    extData[0] = 0x10; // ext ID=1, len=0 (1 byte)
    extData[1] = 0x7f; // audio level value
    extData[2] = 0x00; // padding
    extData[3] = 0x00; // padding

    const pkt = buildRtpPacket({
      extension: true,
      extensionProfile: 0xbede, // one-byte header extension format
      extensionData: extData,
      payloadType: 111,
      payload,
    });

    const r = parseRtpHeader(pkt);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    // 12 + 4 (ext header) + 16 (ext data) = 32
    expect(r.result.payloadOffset).toBe(32);
    expect(r.result.payloadType).toBe(111);

    const extracted = pkt.slice(r.result.payloadOffset);
    expect(extracted.toString('hex')).toBe(payload.toString('hex'));
  });
});
