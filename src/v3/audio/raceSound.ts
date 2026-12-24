// The V3 race sound, as the game sees it. Same shape as RaceSound in
// src/sound.ts, so the two can be swapped. All the sound is made by the kernel
// beside this file, on the browser's audio thread; this class starts it, feeds it
// the car once a frame and looks after mute, page visibility and clean-up.
//
// Browsers only let audio start from a user gesture, so nothing plays until
// unlock() is called from one.

import dspSource from './dsp.js?raw';
import engineSource from './engine.js?raw';
import roadSource from './road.js?raw';
import kernelSource from './kernel.js?raw';
import samplesSource from './samples.js?raw';
import processorSource from './processor.js?raw';
import bakerSource from './baker.js?raw';
import { joinModules } from './joinModules';
import { toFrame, type RaceSoundState } from './state';

export type { RaceSoundState } from './state';

/** Shared with the V2 sound, so the speaker button means the same thing in both. */
const MUTED_STORAGE_KEY = 'apex-racer:muted';
const MASTER_VOLUME = 0.72;
/** Seconds to fade in or out when muting or switching modes. */
const FADE = 0.04;
/** Samples per callback without AudioWorklet: long, so a busy frame does not crackle. */
const FALLBACK_BLOCK = 2048;
/** Milliseconds without a frame after which the next one starts afresh. */
const GAP = 250;

type Sound = { left: Float32Array; right: Float32Array; rate: number; loop: boolean };
type Message = { frame: ReturnType<typeof toFrame> } | { cue: string; value: number | boolean } | { name: string; sound: Sound };
type Kernel = {
  set(frame: ReturnType<typeof toFrame>): void;
  cue(name: string, value: number | boolean): void;
  load(name: string, sound: Sound): void;
  process(left: Float32Array, right: Float32Array, n: number): void;
};

/** The saved choice, or null if there is none or storage is blocked. */
function savedMute() {
  try {
    const saved = window.localStorage.getItem(MUTED_STORAGE_KEY);
    return saved === null ? null : saved === '1';
  } catch {
    return null;
  }
}

const moduleUrl = (sources: string[]) => URL.createObjectURL(new Blob([joinModules(sources)], { type: 'text/javascript' }));

export class RaceSoundV3 {
  muted = savedMute() ?? false;
  /** False silences everything without touching the saved mute choice. Off until V3 is chosen. */
  private enabled = false;
  private pageVisible = true;
  /** A gesture has happened, so audio may start as soon as it is wanted. */
  private unlocked = false;
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  /** Passes a message to the kernel, wherever it runs. Null until it is up. */
  private send: ((message: Message, transfer?: Transferable[]) => void) | null = null;
  /** Messages from before the kernel was up: baked sounds, and the countdown's first bell. */
  private waiting: { message: Message; at: number }[] = [];
  private baking = false;
  private sleepTimer = 0;
  /** When the kernel was last sent a frame. */
  private sentAt = -Infinity;

  /** Call from a click or key press. Safe to call more than once. */
  unlock() {
    this.unlocked = true;
    this.wake();
  }

  setMuted(muted: boolean) {
    this.muted = muted;
    try {
      window.localStorage.setItem(MUTED_STORAGE_KEY, muted ? '1' : '0');
    } catch {
      // Blocked storage: the choice just won't persist
    }
    this.wake();
  }

  /** Switch on for V3, off for the other modes. Off costs nothing: the audio clock stops. */
  setEnabled(enabled: boolean) {
    if (enabled && !this.enabled) this.muted = savedMute() ?? this.muted;
    this.enabled = enabled;
    // Bake early, while the player is still typing their name, so the first bell is ready
    if (enabled) this.bake();
    this.wake();
  }

  /** Pause the audio clock while the page is hidden. */
  setPageVisible(visible: boolean) {
    this.pageVisible = visible;
    this.wake();
  }

  /** Called every frame with the car's state. */
  update(state: RaceSoundState) {
    if (!this.send || !this.audible || this.ctx?.state !== 'running') return;
    const now = performance.now();
    // Muted, or in another look: what happened meanwhile is not to be heard all at once
    const fresh = now - this.sentAt > GAP;
    this.sentAt = now;
    this.send({ frame: { ...toFrame(state), fresh } });
  }

  countdownBeep(go: boolean) {
    this.cue('countdown', go);
  }

  lapChime(personalBest: boolean) {
    this.cue('lap', personalBest);
  }

  invalidLap() {
    this.cue('invalid');
  }

  jump() {
    this.cue('jump');
  }

  /** `strength` 0 to 1: how hard the car came down. */
  land(strength: number) {
    this.cue('land', strength);
  }

  /** Something was run into. `strength` is 0 to 1. */
  knock(strength: number) {
    this.cue('knock', strength);
  }

  crash() {
    this.cue('crash');
  }

  private get audible() {
    return this.enabled && !this.muted;
  }

  private cue(cue: string, value: number | boolean = 0) {
    if (this.audible) this.post({ cue, value });
  }

  private post(message: Message, transfer?: Transferable[]) {
    if (this.send) this.send(message, transfer);
    else this.waiting.push({ message, at: performance.now() });
  }

  /** Makes the audio clock and volume match what is wanted now. */
  private wake() {
    if (this.audible && this.unlocked && !this.ctx) this.start();
    const { ctx, master } = this;
    if (!ctx || !master) return;
    window.clearTimeout(this.sleepTimer);
    master.gain.setTargetAtTime(this.audible ? MASTER_VOLUME : 0, ctx.currentTime, FADE / 3);
    if (this.audible && this.pageVisible) void ctx.resume().catch(() => {});
    else {
      // Let the fade finish, then stop the clock so silence costs nothing
      this.sleepTimer = window.setTimeout(() => void ctx.suspend().catch(() => {}), this.pageVisible ? FADE * 2000 : 0);
    }
  }

  private start() {
    const Context = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Context) return;
    try {
      let ctx = new Context({ latencyHint: 'interactive' });
      if (ctx.sampleRate > 50000) {
        // A studio interface: the extra octave is inaudible and doubles the work
        void ctx.close();
        ctx = new Context({ latencyHint: 'interactive', sampleRate: 48000 });
      }
      this.ctx = ctx;
      this.master = ctx.createGain();
      this.master.gain.value = 0;
      this.master.connect(ctx.destination);
      void this.connectKernel(ctx, this.master);
    } catch (error) {
      console.warn('Audio unavailable', error);
      this.ctx = null;
      this.master = null;
    }
  }

  private async connectKernel(ctx: AudioContext, master: GainNode) {
    const parts = [dspSource, engineSource, roadSource, kernelSource];
    try {
      const url = moduleUrl([...parts, processorSource]);
      await ctx.audioWorklet.addModule(url);
      URL.revokeObjectURL(url);
      const node = new AudioWorkletNode(ctx, 'race-sound-v3', { numberOfInputs: 0, outputChannelCount: [2] });
      node.connect(master);
      this.ready((message, transfer) => node.port.postMessage(message, transfer ?? []));
    } catch (error) {
      // No AudioWorklet: an old browser, or a page served over plain http. Run the
      // same kernel on the main thread instead.
      try {
        const url = moduleUrl(parts);
        const { RaceKernel } = (await import(/* @vite-ignore */ url)) as { RaceKernel: new (sampleRate: number) => Kernel };
        URL.revokeObjectURL(url);
        const kernel = new RaceKernel(ctx.sampleRate);
        const node = ctx.createScriptProcessor(FALLBACK_BLOCK, 0, 2);
        node.onaudioprocess = ({ outputBuffer }) => kernel.process(outputBuffer.getChannelData(0), outputBuffer.getChannelData(1), outputBuffer.length);
        node.connect(master);
        this.ready((message) => {
          if ('frame' in message) kernel.set(message.frame);
          else if ('cue' in message) kernel.cue(message.cue, message.value);
          else kernel.load(message.name, message.sound);
        });
      } catch (fallbackError) {
        console.warn('Audio unavailable', error, fallbackError);
      }
    }
  }

  private ready(send: NonNullable<RaceSoundV3['send']>) {
    this.send = send;
    const now = performance.now();
    for (const { message, at } of this.waiting) {
      // Sounds always go through; a cue is worth playing only if it is still fresh
      if ('sound' in message) send(message, [message.sound.left.buffer, message.sound.right.buffer]);
      else if (now - at < 350) send(message);
    }
    this.waiting = [];
  }

  /** Makes the bells, horns, crowd and sea, away from the main thread. Once. */
  private bake() {
    if (this.baking) return;
    this.baking = true;
    const url = moduleUrl([dspSource, samplesSource, bakerSource]);
    const deliver = ({ name, sound }: { name: string; sound: Sound }) => this.post({ name, sound }, [sound.left.buffer, sound.right.buffer]);
    const onMainThread = async () => {
      const samplesUrl = moduleUrl([dspSource, samplesSource]);
      const { SAMPLES } = (await import(/* @vite-ignore */ samplesUrl)) as { SAMPLES: Record<string, () => Sound> };
      for (const [name, make] of Object.entries(SAMPLES)) {
        await new Promise((resolve) => window.setTimeout(resolve, 30));
        deliver({ name, sound: make() });
      }
    };
    try {
      const worker = new Worker(url, { type: 'module' });
      worker.onmessage = ({ data }) => deliver(data);
      worker.onerror = () => void onMainThread().catch((error) => console.warn('Some sounds are unavailable', error));
    } catch {
      void onMainThread().catch((error) => console.warn('Some sounds are unavailable', error));
    }
  }
}
