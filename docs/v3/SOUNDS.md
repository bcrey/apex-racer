# V3 sounds

Every V3 sound is made by code in this repository. There are no recordings, no sample packs and no downloaded audio, so no third-party license applies and nobody needs a credit.

The sounds belong to the project and carry the same license as the rest of its code. The repository has no license file at the moment.

## Where each sound comes from

All files are in `src/v3/audio/` unless the table says otherwise.

| Sound | When you hear it | How it is made | File |
| --- | --- | --- | --- |
| Engine | Whenever it is running | A model of a 65-degree V6. Six cylinders fire in turn, each into its own exhaust pipe; three pipes join a tailpipe on each side, and six intake trumpets breathe in. The pipes have fixed lengths, so their tone stays put while the revs climb through it. | `engine.js` |
| Revs, gears, limiter | They drive the engine sound | A model of the gearbox that follows speed and throttle | `../drivetrain.ts` |
| Pops and burble | Lifting off at high revs, now and then on a shift or the limiter | Fuel lit inside the same tailpipes | `engine.js` |
| Starter, valves, gear whine | Under the engine | Tones and noise tied to the crank and the wheels | `engine.js` |
| Gear change | Every shift | Struck metal, two teeth about 12 ms apart | `samples.js` |
| Tyre squeal | Sliding, hard braking, wheelspin | Four strips of rubber that stick and slip. They clash in a clumsy slide and settle into a chord in a held drift. | `road.js` |
| Tyre scrub | Sliding | Filtered noise | `road.js` |
| Kerb | On a kerb | Front and rear wheels dropping off each ridge, faster with speed | `road.js` |
| Grass and gravel | Off the road | Soft ground, whipping grass, stray stones | `road.js` |
| Water | In water | Spray, slosh and bubbles | `road.js` |
| Wind and road hum | Rises with speed | Filtered noise with gusts | `road.js` |
| Crowd | Near the grandstand | 46 modelled voices talking at once | `samples.js` |
| Cheer | On a personal best, and whenever the game asks for one | 72 modelled voices, 34 pairs of hands, three whistles | `samples.js` |
| Sea | Near the shore | Six uneven waves over a steady wash | `samples.js` |
| Gulls | Near the shore by day | Falling calls through a modelled beak | `samples.js` |
| Crickets | At night, very quiet | Six crickets, each at its own pitch and pace | `samples.js` |
| 3, 2, 1 | Countdown | A brass bell, struck once | `samples.js` |
| Go | Countdown | Two air horns | `samples.js` |
| Lap | Finishing a lap | A hand bell, two strokes | `samples.js` |
| Personal best | Beating your best lap | A run up four bells | `samples.js` |
| Invalid lap | Cutting the course | A rubber-bulb horn | `samples.js` |
| Jump | Leaving the ground | Springs unloading and a rush of air | `samples.js` |
| Landing | Coming down | Suspension thump, tyre chirp and a rattle, louder for a harder landing | `samples.js` |
| Knock | Running into tyres, boards, walls | The landing's thump and rattle, pitched up. The first blow is the loud one. | `kernel.js` |
| Crash | The end of a race | A bang, folding metal, glass and a hubcap | `samples.js` |
| Echo | On the car, louder by the grandstand | Six short echoes per side and a brief blur | `kernel.js` |

## Published facts used

These are measurements and textbook formulas, not audio or copied code.

- Vowel resonances for the voices are close to the averages Peterson and Barney published in 1952.
- The bells use the usual overtone ratios of a cast bell.
- The filters use the standard formulas from Robert Bristow-Johnson's Audio EQ Cookbook.

## Hear it without playing

```bash
npx tsx scripts/v3/render-sound.ts sound-demo all
```

This writes six WAV files to a `sound-demo` folder: `lap`, `grid`, `sweep`, `road`, `places` and `cues`. They come from the same code the game runs.
