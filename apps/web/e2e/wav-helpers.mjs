// wav-helpers.mjs — Shared WAV I/O helpers for e2e test tooling.
// Extracted from build-composite-wavs.mjs Task 3.1.

export function readWavSamples(buffer) {
  if (buffer.length < 44) throw new Error('WAV file too short');
  const riff = buffer.toString('ascii', 0, 4);
  if (riff !== 'RIFF') throw new Error('Not a RIFF WAV file');
  const fmt = buffer.toString('ascii', 8, 12);
  if (fmt !== 'WAVE') throw new Error('Not a WAVE file');
  const audioFormat = buffer.readUInt16LE(20);
  if (audioFormat !== 1) throw new Error(`Unsupported WAV format: ${audioFormat} (expected PCM=1)`);
  const channels = buffer.readUInt16LE(22);
  const sampleRate = buffer.readUInt32LE(24);
  const bitsPerSample = buffer.readUInt16LE(34);
  const dataChunkId = buffer.toString('ascii', 36, 40);
  let dataOffset, dataSize;
  if (dataChunkId === 'data') {
    dataSize = buffer.readUInt32LE(40);
    dataOffset = 44;
  } else {
    let offset = 36;
    while (offset < buffer.length - 8) {
      if (buffer.toString('ascii', offset, offset + 4) === 'data') {
        dataSize = buffer.readUInt32LE(offset + 4);
        dataOffset = offset + 8;
        break;
      }
      offset += 2;
    }
    if (!dataOffset) throw new Error('Could not find data chunk in WAV');
  }
  const samples = new Int16Array(buffer.buffer.slice(buffer.byteOffset + dataOffset, buffer.byteOffset + dataOffset + dataSize));
  return { channels, sampleRate, bitsPerSample, samples };
}

export function writeWav(samples, sampleRate = 16000, channels = 1, bitsPerSample = 16) {
  const byteRate = sampleRate * channels * (bitsPerSample / 8);
  const blockAlign = channels * (bitsPerSample / 8);
  const dataSize = samples.length * (bitsPerSample / 8);
  const headerSize = 44;
  const totalSize = headerSize + dataSize - 8;

  const buffer = Buffer.alloc(totalSize + 8);
  let offset = 0;

  buffer.write('RIFF', offset); offset += 4;
  buffer.writeUInt32LE(totalSize, offset); offset += 4;
  buffer.write('WAVE', offset); offset += 4;

  buffer.write('fmt ', offset); offset += 4;
  buffer.writeUInt32LE(16, offset); offset += 4;
  buffer.writeUInt16LE(1, offset); offset += 2;
  buffer.writeUInt16LE(channels, offset); offset += 2;
  buffer.writeUInt32LE(sampleRate, offset); offset += 4;
  buffer.writeUInt32LE(byteRate, offset); offset += 4;
  buffer.writeUInt16LE(blockAlign, offset); offset += 2;
  buffer.writeUInt16LE(bitsPerSample, offset); offset += 2;

  buffer.write('data', offset); offset += 4;
  buffer.writeUInt32LE(dataSize, offset); offset += 4;

  for (let i = 0; i < samples.length; i++) {
    buffer.writeInt16LE(samples[i], offset);
    offset += 2;
  }

  return buffer;
}

export function generateSilence(durationMs, sampleRate = 16000) {
  const numSamples = Math.floor(sampleRate * (durationMs / 1000));
  return new Int16Array(numSamples);
}
