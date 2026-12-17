/**
 * Browser audio bridge for Dr. Dawa.
 *
 * Input : microphone -> native AudioContext -> downsample to 16 kHz s16le ->
 *         base64 JSON frames for /live.
 * Output: 24 kHz s16le PCM frames from Gemini -> Web Audio buffer queue.
 *
 * The queue is flushed immediately on interruption so barge-in feels natural.
 */

export interface AudioLevels {
  input: number;
  output: number;
}

const TARGET_INPUT_RATE = 16_000;
const OUTPUT_RATE = 24_000;

function base64FromBytes(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunk) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunk));
  }
  return btoa(binary);
}

function pcm16Base64(samples: Float32Array): string {
  const buffer = new ArrayBuffer(samples.length * 2);
  const view = new DataView(buffer);
  for (let i = 0; i < samples.length; i += 1) {
    const value = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(i * 2, value < 0 ? value * 0x8000 : value * 0x7fff, true);
  }
  return base64FromBytes(new Uint8Array(buffer));
}

function downsampleTo16k(input: Float32Array, inputRate: number): Float32Array {
  if (inputRate <= TARGET_INPUT_RATE) return input;
  const ratio = inputRate / TARGET_INPUT_RATE;
  const outputLength = Math.max(1, Math.floor(input.length / ratio));
  const output = new Float32Array(outputLength);
  for (let i = 0; i < outputLength; i += 1) {
    const start = Math.floor(i * ratio);
    const end = Math.min(input.length, Math.floor((i + 1) * ratio));
    let sum = 0;
    for (let j = start; j < end; j += 1) sum += input[j];
    output[i] = sum / Math.max(1, end - start);
  }
  return output;
}

function decodeBase64Pcm(base64: string): Float32Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  const view = new DataView(bytes.buffer);
  const length = Math.floor(bytes.length / 2);
  const samples = new Float32Array(length);
  for (let i = 0; i < length; i += 1) samples[i] = view.getInt16(i * 2, true) / 32768;
  return samples;
}

function rms(samples: Float32Array | Uint8Array): number {
  if (!samples.length) return 0;
  let sum = 0;
  for (let i = 0; i < samples.length; i += 1) {
    const value = samples instanceof Uint8Array ? (samples[i] - 128) / 128 : samples[i];
    sum += value * value;
  }
  return Math.sqrt(sum / samples.length);
}

export class LiveAudioEngine {
  readonly levels: AudioLevels = { input: 0, output: 0 };

  private stream: MediaStream | null = null;
  private inputContext: AudioContext | null = null;
  private outputContext: AudioContext | null = null;
  private inputSource: MediaStreamAudioSourceNode | null = null;
  private processor: ScriptProcessorNode | null = null;
  private inputAnalyser: AnalyserNode | null = null;
  private outputAnalyser: AnalyserNode | null = null;
  private outputGain: GainNode | null = null;
  private inputTimeData: Uint8Array | null = null;
  private outputTimeData: Uint8Array | null = null;
  private queue = new Set<AudioBufferSourceNode>();
  private nextStartTime = 0;
  private muted = false;
  private onChunk: ((base64: string) => void) | null = null;

  get ready(): boolean {
    return Boolean(this.outputContext && this.inputContext && this.processor);
  }

  /** True while the 24 kHz playback queue still has scheduled audio. */
  get isPlaying(): boolean {
    return this.queue.size > 0;
  }

  async start(stream: MediaStream, onChunk: (base64: string) => void): Promise<void> {
    this.stop();
    this.stream = stream;
    this.onChunk = onChunk;

    const AudioContextClass = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextClass) throw new Error('Web Audio is not supported by this browser.');

    this.outputContext = new AudioContextClass();
    // Do not await resume(): a suspended autoplay context can leave the start
    // promise pending forever. The click that opened the session normally allows
    // it; enqueuePcm() also retries if the context is still suspended.
    if (this.outputContext.state === 'suspended') {
      void this.outputContext.resume().catch(() => {});
    }
    this.outputAnalyser = this.outputContext.createAnalyser();
    this.outputAnalyser.fftSize = 256;
    this.outputAnalyser.smoothingTimeConstant = 0.75;
    this.outputGain = this.outputContext.createGain();
    this.outputGain.gain.value = 1;
    this.outputAnalyser.connect(this.outputGain).connect(this.outputContext.destination);
    this.outputTimeData = new Uint8Array(this.outputAnalyser.fftSize);
    this.nextStartTime = this.outputContext.currentTime + 0.04;

    this.inputContext = new AudioContextClass();
    if (this.inputContext.state === 'suspended') {
      void this.inputContext.resume().catch(() => {});
    }
    this.inputSource = this.inputContext.createMediaStreamSource(stream);
    this.processor = this.inputContext.createScriptProcessor(4096, 1, 1);
    this.inputAnalyser = this.inputContext.createAnalyser();
    this.inputAnalyser.fftSize = 256;
    this.inputAnalyser.smoothingTimeConstant = 0.7;
    this.inputTimeData = new Uint8Array(this.inputAnalyser.fftSize);

    const silentGain = this.inputContext.createGain();
    silentGain.gain.value = 0;
    this.inputSource.connect(this.processor);
    this.inputSource.connect(this.inputAnalyser);
    this.processor.connect(silentGain).connect(this.inputContext.destination);
    this.inputAnalyser.connect(silentGain);

    const inputRate = this.inputContext.sampleRate;
    this.processor.onaudioprocess = (event) => {
      const input = event.inputBuffer.getChannelData(0);
      this.levels.input = Math.min(1, rms(input) * 4.5);
      if (this.muted || !this.onChunk) return;
      const pcm = downsampleTo16k(input, inputRate);
      this.onChunk(pcm16Base64(pcm));
    };
  }

  enqueuePcm(base64: string): void {
    const context = this.outputContext;
    if (!context || context.state === 'closed' || !this.outputAnalyser) return;
    if (context.state === 'suspended') {
      void context.resume().catch(() => {});
    }

    const samples = decodeBase64Pcm(base64);
    if (!samples.length) return;

    const buffer = context.createBuffer(1, samples.length, OUTPUT_RATE);
    buffer.getChannelData(0).set(samples);

    const source = context.createBufferSource();
    source.buffer = buffer;

    // Tiny fades prevent clicks at PCM chunk boundaries.
    const envelope = context.createGain();
    const startAt = Math.max(context.currentTime + 0.012, this.nextStartTime);
    const endAt = startAt + buffer.duration;
    envelope.gain.setValueAtTime(0.0001, startAt);
    envelope.gain.linearRampToValueAtTime(1, startAt + Math.min(0.008, buffer.duration / 4));
    envelope.gain.setValueAtTime(1, Math.max(startAt + 0.008, endAt - 0.008));
    envelope.gain.linearRampToValueAtTime(0.0001, endAt);

    source.connect(envelope).connect(this.outputAnalyser);
    source.onended = () => {
      this.queue.delete(source);
      try {
        envelope.disconnect();
      } catch {
        /* already disconnected */
      }
    };
    this.queue.add(source);
    source.start(startAt);
    this.nextStartTime = endAt;
  }

  flush(): void {
    for (const source of this.queue) {
      try {
        source.stop();
      } catch {
        /* already stopped */
      }
    }
    this.queue.clear();
    if (this.outputContext) {
      this.nextStartTime = this.outputContext.currentTime + 0.04;
    }
    this.levels.output = 0;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (muted) this.levels.input = 0;
  }

  getLevels(): AudioLevels {
    if (this.outputAnalyser && this.outputTimeData && this.outputContext?.state === 'running') {
      this.outputAnalyser.getByteTimeDomainData(this.outputTimeData as Uint8Array<ArrayBuffer>);
      const output = Math.min(1, rms(this.outputTimeData) * 4.2);
      this.levels.output = this.levels.output * 0.65 + output * 0.35;
    } else {
      this.levels.output *= 0.8;
    }

    if (!this.muted && this.inputAnalyser && this.inputTimeData) {
      this.inputAnalyser.getByteTimeDomainData(this.inputTimeData as Uint8Array<ArrayBuffer>);
      const input = Math.min(1, rms(this.inputTimeData) * 4.2);
      this.levels.input = this.levels.input * 0.55 + input * 0.45;
    } else if (this.muted) {
      this.levels.input *= 0.8;
    }

    return this.levels;
  }

  stop(): void {
    this.flush();
    this.onChunk = null;

    if (this.processor) {
      try {
        this.processor.onaudioprocess = null;
        this.processor.disconnect();
      } catch {
        /* ignore */
      }
      this.processor = null;
    }
    if (this.inputSource) {
      try {
        this.inputSource.disconnect();
      } catch {
        /* ignore */
      }
      this.inputSource = null;
    }
    if (this.inputAnalyser) {
      try {
        this.inputAnalyser.disconnect();
      } catch {
        /* ignore */
      }
      this.inputAnalyser = null;
    }
    if (this.outputAnalyser) {
      try {
        this.outputAnalyser.disconnect();
      } catch {
        /* ignore */
      }
      this.outputAnalyser = null;
    }
    if (this.outputGain) {
      try {
        this.outputGain.disconnect();
      } catch {
        /* ignore */
      }
      this.outputGain = null;
    }
    if (this.inputContext && this.inputContext.state !== 'closed') {
      void this.inputContext.close().catch(() => {});
    }
    if (this.outputContext && this.outputContext.state !== 'closed') {
      void this.outputContext.close().catch(() => {});
    }
    this.inputContext = null;
    this.outputContext = null;
    this.inputTimeData = null;
    this.outputTimeData = null;
    this.levels.input = 0;
    this.levels.output = 0;

    if (this.stream) {
      for (const track of this.stream.getTracks()) track.stop();
      this.stream = null;
    }
  }
}
