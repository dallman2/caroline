import { describe, it, expect, vi, beforeEach } from 'vitest';
import dgram from 'dgram';
import { OpusEncoder } from '@discordjs/opus';
import { TranscriptionManager } from './TranscriptionManager';
import type { AssemblyAIProvider } from './AssemblyAIProvider';

function sendUdp(socket: dgram.Socket, msg: Buffer, port: number, address: string): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    socket.send(msg, port, address, (err) => err ? reject(err) : resolve());
  });
}

vi.mock('ioredis', () => {
  return {
    default: vi.fn(function() {
      return {
        publish: vi.fn().mockResolvedValue(undefined),
        xadd: vi.fn().mockResolvedValue('stream-id'),
        on: vi.fn(),
        quit: vi.fn().mockResolvedValue(undefined),
      };
    }),
  };
});

vi.mock('prom-client', () => ({
  Counter: vi.fn(function() { return { inc: vi.fn() }; }),
  Gauge: vi.fn(function() { return { inc: vi.fn(), dec: vi.fn(), set: vi.fn() }; }),
  Histogram: vi.fn(function() { return { observe: vi.fn(), startTimer: vi.fn(() => vi.fn()) }; }),
  register: { setDefaultLabels: vi.fn(), contentType: 'text/plain', metrics: vi.fn().mockResolvedValue('') },
}));

vi.mock('./metrics', () => ({
  activeTranscriptions: { inc: vi.fn(), dec: vi.fn() },
  rtpPacketsReceived: { inc: vi.fn() },
  rtpParseErrors: { inc: vi.fn() },
  decodingDuration: { startTimer: vi.fn(() => vi.fn()) },
  utteranceLatency: { observe: vi.fn() },
}));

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
  header.writeUInt16BE(1234, 2);
  header.writeUInt32BE(48000, 4);
  header.writeUInt32BE(0xdeadbeef, 8);

  const parts: Buffer[] = [header];

  if (opts.csrcList) {
    for (const csrc of opts.csrcList) {
      const b = Buffer.alloc(4);
      b.writeUInt32BE(csrc, 0);
      parts.push(b);
    }
  } else if (cc > 0) {
    parts.push(Buffer.alloc(cc * 4));
  }

  if (opts.extension) {
    const extData = opts.extensionData ?? Buffer.alloc(0);
    const paddedLen = Math.ceil(extData.length / 4) * 4;
    const extHeader = Buffer.alloc(4);
    extHeader.writeUInt16BE(opts.extensionProfile ?? 0xbede, 0);
    extHeader.writeUInt16BE(paddedLen / 4, 2);
    parts.push(extHeader);
    if (paddedLen > 0) {
      const padded = Buffer.alloc(paddedLen);
      extData.copy(padded);
      parts.push(padded);
    }
  }

  parts.push(opts.payload);

  if (opts.padding && opts.paddingBytes && opts.paddingBytes > 0) {
    const pad = Buffer.alloc(opts.paddingBytes);
    pad[opts.paddingBytes - 1] = opts.paddingBytes;
    parts.push(pad);
  }

  return Buffer.concat(parts);
}

function generateSinePCM(
  frequency: number,
  sampleRate: number,
  channels: number,
  durationMs: number
): Buffer {
  const totalSamples = Math.floor((sampleRate * durationMs) / 1000) * channels;
  const buf = Buffer.alloc(totalSamples * 2);
  for (let i = 0; i < totalSamples; i++) {
    const t = Math.floor(i / channels) / sampleRate;
    const amplitude = 16000;
    const sample = Math.round(Math.sin(2 * Math.PI * frequency * t) * amplitude);
    buf.writeInt16LE(sample, i * 2);
  }
  return buf;
}

describe('TranscriptionManager - RTP to Transcription Pipeline', () => {
  let mockTranscribeChunk: ReturnType<typeof vi.fn>;
  let mockProvider: AssemblyAIProvider;
  let manager: TranscriptionManager;

  beforeEach(() => {
    mockTranscribeChunk = vi.fn().mockResolvedValue([]);
    mockProvider = { transcribeChunk: mockTranscribeChunk } as unknown as AssemblyAIProvider;
    manager = new TranscriptionManager(mockProvider);
  });

  it('receives RTP packets, decodes Opus, creates WAV, and calls transcribeChunk', async () => {
    vi.setSystemTime(new Date('2025-01-01T00:00:00Z'));

    const info = await manager.startTranscription(
      'test-lobby',
      'test-producer',
      'test-user',
      { codecs: [{ mimeType: 'audio/opus', payloadType: 100 }] }
    );
    expect(info.port).toBeGreaterThan(0);

    const pcm = generateSinePCM(440, 48000, 2, 1000);
    const encoder = new OpusEncoder(48000, 2);
    const frameSize = 3840;
    const opusFrames: Buffer[] = [];
    for (let i = 0; i < pcm.length; i += frameSize) {
      opusFrames.push(encoder.encode(pcm.subarray(i, i + frameSize)));
    }

    const rtpPackets = opusFrames.map(frame =>
      buildRtpPacket({ payloadType: 111, payload: frame })
    );

    const clientSocket = dgram.createSocket('udp4');
    for (const pkt of rtpPackets) {
      await sendUdp(clientSocket, pkt, info.port, '127.0.0.1');
    }

    await new Promise(r => setTimeout(r, 50));

    vi.setSystemTime(new Date('2025-01-01T00:00:05Z'));

    await sendUdp(clientSocket, rtpPackets[0]!, info.port, '127.0.0.1');
    await new Promise(r => setTimeout(r, 100));

    expect(mockTranscribeChunk).toHaveBeenCalledTimes(1);
    const wavBuffer: Buffer = mockTranscribeChunk.mock.calls[0]![0] as Buffer;
    expect(wavBuffer.length).toBeGreaterThan(44);
    expect(wavBuffer.slice(0, 4).toString()).toBe('RIFF');

    await manager.stopTranscription('test-producer');
    clientSocket.close();
  });

  it('does not call transcribeChunk for silent PCM', async () => {
    vi.setSystemTime(new Date('2025-01-01T00:00:00Z'));

    const info = await manager.startTranscription(
      'test-lobby',
      'silent-producer',
      'test-user',
      { codecs: [{ mimeType: 'audio/opus', payloadType: 100 }] }
    );

    const silencePcm = Buffer.alloc(48000 * 2 * 2 * 1);
    const encoder = new OpusEncoder(48000, 2);
    const frameSize = 3840;
    const opusFrames: Buffer[] = [];
    for (let i = 0; i < silencePcm.length; i += frameSize) {
      opusFrames.push(encoder.encode(silencePcm.subarray(i, i + frameSize)));
    }

    const rtpPackets = opusFrames.map(frame =>
      buildRtpPacket({ payloadType: 111, payload: frame })
    );

    const clientSocket = dgram.createSocket('udp4');
    for (const pkt of rtpPackets) {
      await sendUdp(clientSocket, pkt, info.port, '127.0.0.1');
    }

    await new Promise(r => setTimeout(r, 50));

    vi.setSystemTime(new Date('2025-01-01T00:00:05Z'));

    await sendUdp(clientSocket, rtpPackets[0]!, info.port, '127.0.0.1');
    await new Promise(r => setTimeout(r, 100));

    expect(mockTranscribeChunk).not.toHaveBeenCalled();

    await manager.stopTranscription('silent-producer');
    clientSocket.close();
  });

  it('skips RTP packets with mismatched payload type', async () => {
    vi.setSystemTime(new Date('2025-01-01T00:00:00Z'));

    const info = await manager.startTranscription(
      'test-lobby',
      'mismatch-producer',
      'test-user',
      { codecs: [{ mimeType: 'audio/opus', payloadType: 100 }] }
    );

    const encoder = new OpusEncoder(48000, 2);
    const singlePcm = generateSinePCM(440, 48000, 2, 120);
    const frameSize = 3840;
    const frames: Buffer[] = [];
    for (let i = 0; i < singlePcm.length; i += frameSize) {
      frames.push(encoder.encode(singlePcm.subarray(i, i + frameSize)));
    }

    const matchedFirst = buildRtpPacket({ payloadType: 111, payload: frames[0]! });
    const mismatchedPkts = frames.slice(1).map(frame =>
      buildRtpPacket({ payloadType: 112, payload: frame })
    );

    const clientSocket = dgram.createSocket('udp4');
    await sendUdp(clientSocket, matchedFirst, info.port, '127.0.0.1');
    for (const pkt of mismatchedPkts) {
      await sendUdp(clientSocket, pkt, info.port, '127.0.0.1');
    }

    await new Promise(r => setTimeout(r, 50));

    vi.setSystemTime(new Date('2025-01-01T00:00:05Z'));

    await sendUdp(clientSocket, matchedFirst, info.port, '127.0.0.1');
    await new Promise(r => setTimeout(r, 100));

    expect(mockTranscribeChunk).toHaveBeenCalledTimes(1);
    const wavBuffer: Buffer = mockTranscribeChunk.mock.calls[0]![0] as Buffer;
    expect(wavBuffer.length).toBeGreaterThan(44);
    expect(wavBuffer.slice(0, 4).toString()).toBe('RIFF');

    await manager.stopTranscription('mismatch-producer');
    clientSocket.close();
  });
});
