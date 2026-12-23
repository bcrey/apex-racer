// Runs the race kernel on the browser's audio thread. Joined to the end of the
// kernel's source by raceSound.ts, so it uses RaceKernel without importing it.
/* global RaceKernel, AudioWorkletProcessor, registerProcessor, sampleRate */

class RaceProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    const kernel = new RaceKernel(sampleRate);
    this.kernel = kernel;
    this.port.onmessage = ({ data }) => {
      if (data.frame) kernel.set(data.frame);
      else if (data.cue) kernel.cue(data.cue, data.value);
      else if (data.sound) kernel.load(data.name, data.sound);
    };
  }

  process(_inputs, [output]) {
    this.kernel.process(output[0], output[1] ?? output[0], output[0].length);
    return true;
  }
}

registerProcessor('race-sound-v3', RaceProcessor);
