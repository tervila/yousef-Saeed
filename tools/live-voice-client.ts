#!/usr/bin/env node
/**
 * Dr. Dawa – terminal live-voice client.
 *
 * This is intentionally a terminal harness, not a website. It streams your
 * microphone to the server-side Gemini Live agent, plays the 24 kHz native
 * audio answer back, and prints the live transcript / tool activity.
 *
 * Requirements: the Dr. Dawa server (`npm run dev`) running and a microphone
 * (sox, rec or arecord) + speaker (aplay, play or ffplay). If no audio device
 * is available, use --text (type instead of talk) and/or --save-audio to
 * inspect the generated speech.
 *
 * Examples:
 *   npm run agent:voice
 *   npm run agent:voice -- --text
 *   npm run agent:voice -- --input recording.wav --save-audio out.wav
 *   npm run agent:voice -- --status
 */

import { spawn, spawnSync, type ChildProcess } from 'child_process';
import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import readline from 'readline';
import { WebSocket } from 'ws';

// Local convenience: read DR_DAWA_ACCESS_TOKEN / DR_DAWA_WS_URL from the same
// git-ignored .env as the server, so a local call needs no exported secrets.
dotenv.config({ quiet: true });

// ---------------------------------------------------------------------------
// CLI parsing
// ---------------------------------------------------------------------------

interface Options {
  url: string;
  text: boolean;
  input?: string;
  saveAudio?: string;
  noPlay: boolean;
  statusOnly: boolean;
  say?: string;
  durationMs?: number;
  micDevice?: string;
  token?: string;
  audioCheck: boolean;
}

function parseArgs(argv: string[]): Options {
  const options: Options = {
    url: process.env.DR_DAWA_WS_URL || 'ws://127.0.0.1:3000/live',
    text: false,
    noPlay: false,
    statusOnly: false,
    audioCheck: false,
    token: process.env.DR_DAWA_ACCESS_TOKEN || undefined
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    switch (arg) {
      case '--url':
        options.url = String(argv[++i] || options.url);
        break;
      case '--text':
        options.text = true;
        break;
      case '--input':
        options.input = String(argv[++i] || '');
        break;
      case '--save-audio':
        options.saveAudio = String(argv[++i] || 'recordings/dr-dawa-reply.wav');
        break;
      case '--no-play':
        options.noPlay = true;
        break;
      case '--status':
        options.statusOnly = true;
        break;
      case '--audio-check':
        options.audioCheck = true;
        break;
      case '--token':
        options.token = String(argv[++i] || '');
        break;
      case '--say':
        options.say = String(argv[++i] || '');
        break;
      case '--duration':
        options.durationMs = Number(argv[++i]) * 1000;
        break;
      case '--mic-device':
        options.micDevice = String(argv[++i] || '');
        break;
      case '--help':
      case '-h':
        printHelp();
        process.exit(0);
        break;
      default:
        if (!arg.startsWith('-') && !options.say) options.say = arg;
        break;
    }
  }
  return options;
}

function printHelp(): void {
  console.log(`
Dr. Dawa – terminal live voice client

  --url <ws://.../live>     WebSocket endpoint (default ws://127.0.0.1:3000/live)
  --text                    Type messages instead of using a microphone
  --say "<text>"            Send one text message after the greeting
  --input <file.wav|pcm>    Stream a recorded 16-bit PCM/WAV file as microphone input
  --mic-device <device>     Pass a device name to sox/arecord
  --save-audio <file.wav>   Save Dr. Dawa's 24 kHz PCM reply to a WAV file
  --no-play                 Do not play the reply audio
  --duration <seconds>      Exit automatically after N seconds
  --token <secret>          Live access token (or set DR_DAWA_ACCESS_TOKEN)
  --status                  Print /api/status and exit
  --audio-check             Check microphone/speaker tools and print setup help
  -h, --help                Show this help

Commands while connected: /interrupt, /report <id>, /status, /exit
`);
}

// ---------------------------------------------------------------------------
// Small utilities
// ---------------------------------------------------------------------------

function which(command: string): string | null {
  const probe = spawnSync(process.platform === 'win32' ? 'where' : 'which', [command], {
    stdio: 'ignore'
  });
  return probe.status === 0 ? command : null;
}

function timestamp(): string {
  return new Date().toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

function log(kind: string, message: string): void {
  console.log(`${timestamp()} ${kind} ${message}`);
}

function truncate(value: string, max = 220): string {
  return value.length > max ? `${value.slice(0, max)}…` : value;
}

function httpOrigin(wsUrl: string): string {
  const url = new URL(wsUrl);
  url.protocol = url.protocol === 'wss:' ? 'https:' : 'http:';
  url.pathname = '';
  url.search = '';
  url.hash = '';
  return url.origin;
}

function httpStatusUrl(wsUrl: string): string {
  return `${httpOrigin(wsUrl)}/api/status`;
}

async function fetchLiveTicket(wsUrl: string, token?: string): Promise<{ ticket: string | null; error?: string }> {
  const origin = httpOrigin(wsUrl);

  let authInfo: { required?: boolean; configured?: boolean } | null = null;
  try {
    const response = await fetch(`${origin}/api/live/auth-status`);
    if (response.ok) authInfo = (await response.json()) as { required?: boolean; configured?: boolean };
  } catch {
    // Server unreachable or old build; the WebSocket error will explain it.
    return { ticket: null };
  }

  if (!authInfo?.required) return { ticket: null };

  if (!token) {
    return {
      ticket: null,
      error:
        'the server requires authentication. Set LIVE_ACCESS_TOKEN on the server and pass the same value with --token or DR_DAWA_ACCESS_TOKEN.'
    };
  }

  let response: Response;
  try {
    response = await fetch(`${origin}/api/live/ticket`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json'
      },
      body: '{}'
    });
  } catch (error: any) {
    return { ticket: null, error: `could not reach the ticket endpoint (${error?.message || error}).` };
  }

  if (!response.ok) {
    let detail = '';
    try {
      const data = (await response.json()) as { error?: string; message?: string };
      detail = data.message || data.error || '';
    } catch {
      /* ignore */
    }
    if (response.status === 401) {
      return { ticket: null, error: `the access token was rejected (401). ${detail}` };
    }
    if (response.status === 503) {
      return {
        ticket: null,
        error: `server authentication is not configured (503). Set LIVE_ACCESS_TOKEN (at least 16 characters) and restart the server. ${detail}`
      };
    }
    if (response.status === 429) {
      return { ticket: null, error: 'too many failed authentication attempts. Wait one minute and try again.' };
    }
    return { ticket: null, error: `ticket request failed (${response.status}). ${detail}` };
  }

  const data = (await response.json()) as { ticket?: string };
  if (!data.ticket) return { ticket: null, error: 'the server did not return a ticket.' };
  return { ticket: data.ticket };
}

function audioCheck(): void {
  console.log('\nDr. Dawa audio device check\n');
  console.log(`Platform : ${process.platform} (${process.arch})`);
  console.log(`Node     : ${process.version}`);
  console.log(`Terminal : ${process.stdin.isTTY ? 'interactive' : 'not interactive (use a normal terminal window)'}\n`);

  const microphoneTools = ['sox', 'rec', 'arecord'];
  const playerTools = ['aplay', 'play', 'ffplay'];
  const foundMic = microphoneTools.filter((tool) => which(tool));
  const foundPlayer = playerTools.filter((tool) => which(tool));

  console.log('Microphone capture tools:');
  for (const tool of microphoneTools) console.log(`  ${which(tool) ? '✅' : '❌'} ${tool}`);
  console.log('Speaker playback tools:');
  for (const tool of playerTools) console.log(`  ${which(tool) ? '✅' : '❌'} ${tool}`);

  console.log('');
  if (foundMic.length === 0 || foundPlayer.length === 0) {
    console.log('Install a recorder/player for your system:\n');
    if (process.platform === 'darwin') {
      console.log('  macOS:        brew install sox');
      console.log('  Microphone:   System Settings → Privacy & Security → Microphone → allow Terminal');
    } else if (process.platform === 'linux') {
      console.log('  Debian/Ubuntu: sudo apt update && sudo apt install sox alsa-utils');
      console.log('  Fedora:        sudo dnf install sox alsa-utils');
      console.log('  Then test:     arecord -d 3 -f S16_LE -r 16000 -c 1 test.wav && aplay test.wav');
    } else {
      console.log('  Windows: use WSL2 with PulseAudio, or use a recorded WAV:');
      console.log('           npm run agent:voice -- --input question.wav --save-audio reply.wav');
    }
    console.log('');
    console.log('You can still use Dr. Dawa without any audio device:');
    console.log('  npm run agent:voice -- --text                          (type instead of talk)');
    console.log('  npm run agent:voice -- --input question.wav --save-audio reply.wav');
    console.log('  npm run agent:voice -- --no-play --save-audio reply.wav');
  } else {
    console.log(`Ready: microphone via ${foundMic[0]}, playback via ${foundPlayer[0]}.`);
    console.log('Tip: headphones reduce echo and make interruptions/barge-in behave better.');
  }
  console.log('');
}

function installHint(kind: 'microphone' | 'player'): string {
  if (process.platform === 'darwin') return 'Install sox with: brew install sox';
  if (process.platform === 'linux') return 'Install sox/alsa-utils with: sudo apt install sox alsa-utils';
  return 'On Windows use WSL2 with PulseAudio, or use --input/--save-audio with WAV files.';
}

async function printStatus(wsUrl: string): Promise<void> {
  const response = await fetch(httpStatusUrl(wsUrl));
  const data = await response.json();
  console.log(JSON.stringify(data, null, 2));
}

// ---------------------------------------------------------------------------
// WAV helpers (16-bit PCM only, enough for mic / Gemini audio)
// ---------------------------------------------------------------------------

interface ParsedWav {
  sampleRate: number;
  channels: number;
  samples: Int16Array; // interleaved
  bitsPerSample: number;
}

function parseWav(buffer: Buffer): ParsedWav {
  if (buffer.toString('ascii', 0, 4) !== 'RIFF' || buffer.toString('ascii', 8, 12) !== 'WAVE') {
    throw new Error('Not a RIFF/WAVE file');
  }

  let offset = 12;
  let fmt: { audioFormat: number; channels: number; sampleRate: number; bitsPerSample: number } | null = null;
  let data: Buffer | null = null;

  while (offset + 8 <= buffer.length) {
    const chunkId = buffer.toString('ascii', offset, offset + 4);
    const chunkSize = buffer.readUInt32LE(offset + 4);
    const body = offset + 8;

    if (chunkId === 'fmt ') {
      fmt = {
        audioFormat: buffer.readUInt16LE(body),
        channels: buffer.readUInt16LE(body + 2),
        sampleRate: buffer.readUInt32LE(body + 4),
        bitsPerSample: buffer.readUInt16LE(body + 14)
      };
    } else if (chunkId === 'data') {
      data = buffer.subarray(body, Math.min(body + chunkSize, buffer.length));
    }

    offset = body + chunkSize + (chunkSize % 2);
  }

  if (!fmt) throw new Error('WAV fmt chunk missing');
  if (!data) throw new Error('WAV data chunk missing');
  if (fmt.bitsPerSample !== 16) throw new Error(`Only 16-bit PCM WAV is supported (got ${fmt.bitsPerSample}-bit)`);
  if (fmt.audioFormat !== 1) throw new Error(`Only uncompressed PCM WAV is supported (format ${fmt.audioFormat})`);

  const sampleCount = Math.floor(data.length / 2);
  const samples = new Int16Array(sampleCount);
  for (let i = 0; i < sampleCount; i += 1) {
    samples[i] = data.readInt16LE(i * 2);
  }

  return { sampleRate: fmt.sampleRate, channels: fmt.channels, samples, bitsPerSample: 16 };
}

/** Downmix to mono and resample to 16 kHz with linear interpolation. */
function toMono16k(wav: ParsedWav): Buffer {
  const { samples, channels, sampleRate } = wav;
  const frames = Math.floor(samples.length / channels);
  const mono = new Float32Array(frames);

  for (let frame = 0; frame < frames; frame += 1) {
    let sum = 0;
    for (let channel = 0; channel < channels; channel += 1) {
      sum += samples[frame * channels + channel];
    }
    mono[frame] = sum / channels;
  }

  const targetRate = 16000;
  if (sampleRate === targetRate) {
    const out = Buffer.alloc(frames * 2);
    for (let i = 0; i < frames; i += 1) out.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(mono[i]))), i * 2);
    return out;
  }

  const outputFrames = Math.max(1, Math.round((frames * targetRate) / sampleRate));
  const out = Buffer.alloc(outputFrames * 2);
  for (let i = 0; i < outputFrames; i += 1) {
    const position = (i * sampleRate) / targetRate;
    const index = Math.floor(position);
    const fraction = position - index;
    const a = mono[Math.min(index, frames - 1)] || 0;
    const b = mono[Math.min(index + 1, frames - 1)] || 0;
    const value = a + (b - a) * fraction;
    out.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(value))), i * 2);
  }
  return out;
}

function wavHeader(dataLength: number, sampleRate = 24000, channels = 1, bitsPerSample = 16): Buffer {
  const header = Buffer.alloc(44);
  const byteRate = (sampleRate * channels * bitsPerSample) / 8;
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + dataLength, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE((channels * bitsPerSample) / 8, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write('data', 36);
  header.writeUInt32LE(dataLength, 40);
  return header;
}

// ---------------------------------------------------------------------------
// Audio capture / playback (OS tools, no native Node audio dependency)
// ---------------------------------------------------------------------------

class AudioOutput {
  private player: ChildProcess | null = null;
  private playerCommand: string | null = null;
  private warned = false;
  private readonly chunks: Buffer[] = [];
  private readonly savePath?: string;
  private readonly enabled: boolean;

  constructor(noPlay: boolean, savePath?: string) {
    this.savePath = savePath;
    this.enabled = !noPlay;
  }

  private detectPlayer(): { command: string; args: string[] } | null {
    if (which('aplay')) return { command: 'aplay', args: ['-q', '-t', 'raw', '-f', 'S16_LE', '-r', '24000', '-c', '1'] };
    if (which('play')) return { command: 'play', args: ['-q', '-t', 'raw', '-r', '24000', '-e', 'signed', '-b', '16', '-c', '1', '-'] };
    if (which('ffplay')) {
      return {
        command: 'ffplay',
        args: ['-loglevel', 'quiet', '-nodisp', '-autoexit', '-f', 's16le', '-ar', '24000', '-ac', '1', '-']
      };
    }
    return null;
  }

  write(pcm: Buffer): void {
    this.chunks.push(pcm);
    if (!this.enabled) return;

    if (!this.player) {
      const detected = this.detectPlayer();
      if (!detected) {
        if (!this.warned) {
          this.warned = true;
          log('⚠️', `No audio player found (aplay/play/ffplay). ${installHint('player')}`);
          log('ℹ️', 'Use --save-audio reply.wav to keep Dr. Dawa\'s spoken reply as a file.');
        }
        return;
      }
      this.playerCommand = `${detected.command} ${detected.args.join(' ')}`;
      this.player = spawn(detected.command, detected.args, { stdio: ['pipe', 'ignore', 'ignore'] });
      this.player.on('error', () => {
        this.player = null;
      });
      log('🔊', `playback via ${detected.command}`);
    }

    try {
      this.player.stdin?.write(pcm);
    } catch {
      this.player = null;
    }
  }

  stop(): void {
    if (this.player) {
      try {
        this.player.stdin?.end();
        this.player.kill('SIGTERM');
      } catch {
        /* ignore */
      }
      this.player = null;
    }
  }

  get heardCommand(): string | null {
    return this.playerCommand;
  }

  finalize(): string | null {
    this.stop();
    if (!this.savePath) return null;
    const data = Buffer.concat(this.chunks);
    if (data.length === 0) return null;
    fs.mkdirSync(path.dirname(path.resolve(this.savePath)), { recursive: true });
    fs.writeFileSync(this.savePath, Buffer.concat([wavHeader(data.length), data]));
    return this.savePath;
  }
}

class MicrophoneCapture {
  private child: ChildProcess | null = null;
  private stopping = false;
  private readonly chunkBytes = 3200; // 100 ms of 16 kHz 16-bit mono
  private accumulator = Buffer.alloc(0);

  constructor(
    private readonly socket: WebSocket,
    private readonly device?: string
  ) {}

  start(): boolean {
    let command: string | null = null;
    let args: string[] = [];

    if (this.device && which('arecord')) {
      command = 'arecord';
      args = ['-q', '-D', this.device, '-f', 'S16_LE', '-r', '16000', '-c', '1', '-t', 'raw'];
    } else if (which('sox')) {
      command = 'sox';
      args = ['-q', '-d', '-t', 'raw', '-r', '16000', '-e', 'signed', '-b', '16', '-c', '1', '-'];
    } else if (which('rec')) {
      command = 'rec';
      args = ['-q', '-t', 'raw', '-r', '16000', '-e', 'signed', '-b', '16', '-c', '1', '-'];
    } else if (which('arecord')) {
      command = 'arecord';
      args = ['-q', '-f', 'S16_LE', '-r', '16000', '-c', '1', '-t', 'raw'];
    }

    if (!command) {
      log('🎤', `No microphone tool found (sox/rec/arecord). ${installHint('microphone')}`);
      log('🎤', 'Falling back to text mode. Run with --audio-check for full device diagnostics.');
      return false;
    }

    this.child = spawn(command, args, { stdio: ['ignore', 'pipe', 'ignore'] });
    this.child.stdout?.on('data', (data: Buffer) => this.consume(data));
    this.child.on('error', (error) => {
      if (!this.stopping) log('🎤', `microphone error: ${error.message}. ${installHint('microphone')}`);
    });
    this.child.on('exit', (code) => {
      if (!this.stopping && code && code !== 0) {
        log('⚠️', `microphone process stopped (exit ${code}). Check the device/permissions, or use --text/--input.`);
      }
    });
    log('🎤', `listening via ${command}. Speak naturally, just like ChatGPT voice mode.`);
    log('🎧', 'use headphones to avoid echo and get reliable barge-in');
    return true;
  }

  private consume(data: Buffer): void {
    this.accumulator = Buffer.concat([this.accumulator, data]);
    while (this.accumulator.length >= this.chunkBytes) {
      const chunk = this.accumulator.subarray(0, this.chunkBytes);
      this.accumulator = this.accumulator.subarray(this.chunkBytes);
      if (this.socket.readyState === WebSocket.OPEN) {
        this.socket.send(JSON.stringify({ audio: chunk.toString('base64') }));
      }
    }
  }

  stop(): void {
    this.stopping = true;
    if (this.child) {
      try {
        this.child.kill('SIGTERM');
      } catch {
        /* ignore */
      }
      this.child = null;
    }
    if (this.socket.readyState === WebSocket.OPEN) {
      try {
        this.socket.send(JSON.stringify({ type: 'audioStreamEnd' }));
      } catch {
        /* ignore */
      }
    }
  }
}

function streamPcm(socket: WebSocket, pcm: Buffer, label: string): void {
  const chunkBytes = 3200;
  let offset = 0;
  log('📼', `streaming ${label} (${(pcm.length / 32000).toFixed(1)}s of 16 kHz audio)`);

  const timer = setInterval(() => {
    if (socket.readyState !== WebSocket.OPEN || offset >= pcm.length) {
      clearInterval(timer);
      if (socket.readyState === WebSocket.OPEN) {
        try {
          socket.send(JSON.stringify({ type: 'audioStreamEnd' }));
        } catch {
          /* ignore */
        }
      }
      return;
    }
    const chunk = pcm.subarray(offset, Math.min(offset + chunkBytes, pcm.length));
    offset += chunkBytes;
    socket.send(JSON.stringify({ audio: chunk.toString('base64') }));
  }, 100);
}

// ---------------------------------------------------------------------------
// Main session
// ---------------------------------------------------------------------------

async function main(): Promise<void> {
  const options = parseArgs(process.argv.slice(2));

  if (options.statusOnly) {
    await printStatus(options.url);
    return;
  }

  if (options.audioCheck) {
    audioCheck();
    return;
  }

  const auth = await fetchLiveTicket(options.url, options.token);
  if (auth.error) {
    console.error(`\n🔐 Authentication problem: ${auth.error}\n`);
    process.exit(2);
  }
  if (auth.ticket) {
    const url = new URL(options.url);
    url.searchParams.set('ticket', auth.ticket);
    options.url = url.toString();
    log('🔐', 'authenticated with a short-lived, single-use session ticket');
  } else if (options.token) {
    log('ℹ️', 'a token was supplied, but the server does not require authentication.');
  }

  console.log(`
╔════════════════════════════════════════════════════════════════╗
║  Dr. Dawa – Real-Time Voice Agent (Gemini Live)                ║
║  Egyptian Arabic · pharmacy tools · barge-in · live audio      ║
╚════════════════════════════════════════════════════════════════╝
connecting to ${options.url}
`);

  let mic: MicrophoneCapture | null = null;
  const output = new AudioOutput(options.noPlay, options.saveAudio);
  let inputStarted = false;
  let exiting = false;

  const socket = new WebSocket(options.url);

  const finalizeAndExit = (code = 0) => {
    if (exiting) return;
    exiting = true;
    gracefulShutdown = null;
    mic?.stop();
    const saved = output.finalize();
    if (saved) log('💾', `saved reply audio to ${saved}`);
    try {
      if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ type: 'end' }));
      socket.close();
    } catch {
      /* ignore */
    }
    setTimeout(() => process.exit(code), 200);
  };

  gracefulShutdown = () => finalizeAndExit(0);

  const startInput = () => {
    if (inputStarted) return;
    inputStarted = true;

    if (options.input) {
      const raw = fs.readFileSync(options.input);
      const pcm = options.input.toLowerCase().endsWith('.wav') ? toMono16k(parseWav(raw)) : raw;
      streamPcm(socket, pcm, options.input);
      return;
    }

    if (options.text) {
      log('⌨️', 'text mode: type Arabic (or English) and press Enter. /exit to finish.');
      return;
    }

    mic = new MicrophoneCapture(socket, options.micDevice);
    if (!mic.start()) {
      options.text = true;
      log('⌨️', 'text mode enabled. Type your message and press Enter.');
    }
  };

  socket.on('open', () => log('🔗', 'WebSocket connected, starting Gemini Live session…'));

  socket.on('message', (raw: Buffer) => {
    let message: any;
    try {
      message = JSON.parse(raw.toString());
    } catch {
      return;
    }

    if (message.status === 'connected') {
      if (message.mode === 'gemini-live') {
        log('✅', `live session ready | model=${message.model} voice=${message.voice} lang=${message.languageCode}${message.resumed ? ' (resumed)' : ''}`);
        startInput();
        if (options.say) {
          setTimeout(() => {
            if (socket.readyState === WebSocket.OPEN) {
              log('⌨️', `you (text): ${options.say}`);
              socket.send(JSON.stringify({ type: 'clientContent', text: options.say }));
            }
          }, 1200);
        }
      } else if (message.mode === 'fallback') {
        log('⚠️', message.notice || 'Gemini Live is not available on the server.');
      }
      return;
    }

    if (message.status === 'reconnecting') {
      log('🔄', `reconnecting (${message.reason}) attempt ${message.attempt}, in ${message.delayMs}ms…`);
      return;
    }

    if (message.status === 'warning') {
      log('⚠️', message.message);
      return;
    }

    if (message.status === 'error') {
      log('❌', `${message.code}: ${message.messageAr || message.message}`);
      if (!message.retryable) {
        if (message.code === 'missing_api_key') {
          log('ℹ️', 'Set GEMINI_API_KEY in the server environment (.env) and restart. See LIVE_AGENT.md.');
        }
        finalizeAndExit(2);
      }
      return;
    }

    if (message.audio) {
      output.write(Buffer.from(message.audio, 'base64'));
      return;
    }

    if (message.interrupted) {
      output.stop();
      log('✋', `interrupted (${message.reason}) – playback flushed, agent is listening again`);
      return;
    }

    if (message.inputTranscript) {
      log('🧑', truncate(String(message.inputTranscript)));
      return;
    }

    if (message.outputTranscript) {
      log('🩺', truncate(String(message.outputTranscript)));
      return;
    }

    if (message.type === 'toolCall') {
      log('🛠️', `tool call → ${message.name} ${truncate(JSON.stringify(message.args || {}), 160)}`);
      return;
    }

    if (message.type === 'toolResult') {
      log('🧾', `tool result ← ${message.name} [${message.status}] ${truncate(JSON.stringify(message.summary || {}), 160)}`);
      return;
    }

    if (message.emergency) {
      console.log('\n🚨🚨🚨  طوارئ طبية  🚨🚨🚨');
      console.log(message.emergency.immediateActionAr);
      console.log(`علامات: ${(message.emergency.warningSigns || []).join('، ')}`);
      console.log(`${message.emergency.emergencyContact}\n`);
      return;
    }

    if (message.turnComplete) return;
  });

  socket.on('close', () => {
    if (!exiting) log('🔌', 'connection closed');
    finalizeAndExit(exiting ? 0 : 1);
  });

  socket.on('error', (error: Error) => {
    log('❌', `WebSocket error: ${error.message}`);
    if (/401|Unauthorized/i.test(error.message)) {
      log('🔐', 'Authentication failed. Set LIVE_ACCESS_TOKEN on the server and pass the same value with --token or DR_DAWA_ACCESS_TOKEN.');
    } else if (/403|Forbidden/i.test(error.message)) {
      log('🔐', 'This origin is not allowed. Add it to LIVE_ALLOWED_ORIGINS on the server.');
    } else if (/429|Too Many Requests/i.test(error.message)) {
      log('🔐', 'Too many authentication attempts. Wait one minute and try again.');
    } else if (/503|Service Unavailable/i.test(error.message)) {
      log('🔐', 'Server authentication is not configured. Set LIVE_ACCESS_TOKEN (16+ characters) and restart.');
    } else {
      log('ℹ️', 'Is the Dr. Dawa server running? npm run dev');
    }
    finalizeAndExit(1);
  });

  // Terminal commands + optional typed conversation.
  if (process.stdin.isTTY) {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, prompt: '> ' });
    rl.prompt();
    rl.on('line', (line) => {
      const text = line.trim();
      if (!text) {
        rl.prompt();
        return;
      }
      if (text === '/exit' || text === '/quit') {
        rl.close();
        finalizeAndExit(0);
        return;
      }
      if (text === '/interrupt') {
        output.stop();
        if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ type: 'interrupt' }));
        log('✋', 'playback flushed');
        rl.prompt();
        return;
      }
      if (text.startsWith('/status')) {
        printStatus(options.url).catch((error) => log('❌', String(error)));
        rl.prompt();
        return;
      }
      if (text.startsWith('/report')) {
        const reportId = text.split(/\s+/)[1];
        if (!reportId) {
          log('ℹ️', 'usage: /report REP-12345678');
        } else {
          const url = new URL(httpStatusUrl(options.url));
          url.pathname = `/api/medical-reports/${reportId}`;
          fetch(url.toString())
            .then((response) => response.json())
            .then((data) => console.log(JSON.stringify(data, null, 2)))
            .catch((error) => log('❌', String(error)));
        }
        rl.prompt();
        return;
      }
      if (socket.readyState === WebSocket.OPEN) {
        log('⌨️', `you (text): ${text}`);
        socket.send(JSON.stringify({ type: 'clientContent', text }));
      }
      rl.prompt();
    });
    rl.on('close', () => finalizeAndExit(0));
  }

  if (options.durationMs) {
    setTimeout(() => finalizeAndExit(0), options.durationMs);
  }
}

let gracefulShutdown: (() => void) | null = null;

process.on('SIGINT', () => {
  if (gracefulShutdown) gracefulShutdown();
  else process.exit(0);
});

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
