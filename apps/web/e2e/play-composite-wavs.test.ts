// @low-signal: mocks child_process.spawn boundary
import { describe, it, expect, vi } from 'vitest';
import { EventEmitter } from 'node:events';
import { resolveDevices, playPair, enumerateAudioToolboxDevices } from './play-composite-wavs.mjs';

function fakeSpawn() {
  const emitter = new EventEmitter();
  const out = Object.assign(emitter, {
    stdout: Object.assign(new EventEmitter(), { setEncoding: vi.fn() }),
    stderr: Object.assign(new EventEmitter(), { setEncoding: vi.fn() }),
    kill: vi.fn(),
    on: emitter.on.bind(emitter),
    once: emitter.once.bind(emitter),
    emit: emitter.emit.bind(emitter),
  });

  // Emit close after a tick
  if (!stderr.includes('CoreAudio devices')) {
    // This is a playback spawn (not device enumeration) — close immediately
    // but let the caller trigger close via the emitter
  }

  return out;
}

function fakeListDevicesSpawn(stderrContent, exitCode = 0) {
  const emitter = new EventEmitter();
  const stderr = Object.assign(new EventEmitter(), { setEncoding: vi.fn() });
  const stdout = Object.assign(new EventEmitter(), { setEncoding: vi.fn() });

  const out = Object.assign(emitter, {
    stdout,
    stderr,
    kill: vi.fn(),
  });

  // Emit stderr data then close on next tick
  queueMicrotask(() => {
    if (stderrContent) {
      stderr.emit('data', stderrContent);
    }
    emitter.emit('close', exitCode);
  });

  return out;
}

const DEVICE_LIST_STDERR = `
[AudioToolbox @ 0x123] CoreAudio devices:
[AudioToolbox @ 0x123] [0]                    AORUS FO48U, 1C540048-0000-0000-111F-0103803C2278
[AudioToolbox @ 0x123] [1]                  BlackHole 2ch, BlackHole2ch_UID
[AudioToolbox @ 0x123] [2]         MacBook Pro Microphone, BuiltInMicrophoneDevice
[AudioToolbox @ 0x123] [3]           MacBook Pro Speakers, BuiltInSpeakerDevice
[AudioToolbox @ 0x123] [4]                  BlackHole 16ch, BlackHole16ch_UID
`;

describe('enumerateAudioToolboxDevices', () => {
  it('parses device indices from ffmpeg stderr', async () => {
    const spawnMock = vi.fn(() => fakeListDevicesSpawn(DEVICE_LIST_STDERR, 0));
    const devices = await enumerateAudioToolboxDevices(spawnMock);
    expect(devices.length).toBeGreaterThanOrEqual(4);
    expect(devices.find(d => d.name === 'BlackHole 2ch')?.index).toBe(1);
    expect(devices.find(d => d.name === 'BlackHole 16ch')?.index).toBe(4);
  });

  it('rejects when ffmpeg exits non-zero', async () => {
    const spawnMock = vi.fn(() => fakeListDevicesSpawn('', 1));
    await expect(enumerateAudioToolboxDevices(spawnMock)).rejects.toThrow(/exited with code/);
  });
});

describe('resolveDevices', () => {
  it('finds both devices by exact name', async () => {
    const args = { device1: 'BlackHole 2ch', device2: 'BlackHole 16ch' };
    const spawnMock = vi.fn(() => fakeListDevicesSpawn(DEVICE_LIST_STDERR, 0));
    const { dev1, dev2 } = await resolveDevices(args, spawnMock);
    expect(dev1.index).toBe(1);
    expect(dev2.index).toBe(4);
  });

  it('finds devices by substring match', async () => {
    const args = { device1: '2ch', device2: '16ch' };
    const spawnMock = vi.fn(() => fakeListDevicesSpawn(DEVICE_LIST_STDERR, 0));
    const { dev1, dev2 } = await resolveDevices(args, spawnMock);
    expect(dev1.index).toBe(1);
    expect(dev2.index).toBe(4);
  });

  it('throws when a device is missing', async () => {
    const args = { device1: 'BlackHole 2ch', device2: 'Nonexistent' };
    const spawnMock = vi.fn(() => fakeListDevicesSpawn(DEVICE_LIST_STDERR, 0));
    await expect(resolveDevices(args, spawnMock)).rejects.toThrow('Device not found');
  });
});

describe('playPair', () => {
  it('spawns two ffmpeg processes with correct device index args', () => {
    const spawnMock = vi.fn(() => fakeSpawn());
    const dev1 = { index: 1, name: 'BlackHole 2ch' };
    const dev2 = { index: 4, name: 'BlackHole 16ch' };

    const { child1, child2 } = playPair('/tmp/v1.wav', dev1, '/tmp/v2.wav', dev2, spawnMock);

    expect(spawnMock).toHaveBeenCalledTimes(2);

    // First call: voice-1 → device index 1
    const call1Args = spawnMock.mock.calls[0][1];
    expect(call1Args).toContain('-audio_device_index');
    expect(call1Args[call1Args.indexOf('-audio_device_index') + 1]).toBe('1');

    // Second call: voice-2 → device index 4
    const call2Args = spawnMock.mock.calls[1][1];
    expect(call2Args).toContain('-audio_device_index');
    expect(call2Args[call2Args.indexOf('-audio_device_index') + 1]).toBe('4');

    // Both children have kill available for cleanup
    expect(typeof child1.kill).toBe('function');
    expect(typeof child2.kill).toBe('function');
  });
});
