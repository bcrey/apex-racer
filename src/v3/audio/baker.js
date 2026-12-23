// Bakes every sample in a Worker and posts each one as it comes out of the oven.
// Joined to the end of samples.js by raceSound.ts, so it uses SAMPLES without
// importing it.
/* global SAMPLES, self */

for (const [name, make] of Object.entries(SAMPLES)) {
  const sound = make();
  self.postMessage({ name, sound }, [sound.left.buffer, sound.right.buffer]);
}
self.close();
