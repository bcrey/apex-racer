# V3 decisions

Calls made while building V3, and why. Change any of them; most are one number or one file.

## Art direction

**V3 is a vintage Riviera racing poster.** Flat inks, a hard low sun, violet shade, and crayon grain only where two tones meet. No outlines, no glow, no blur. The circuit is a made-up headland called Capo Apice.

Turn 1 was mocked up in four styles (`style-mockups.jpg`):

| Style | Why it lost, or won |
| --- | --- |
| **Lithograph poster** | Won. The car reads at any size, it suits racing, and it does not look like art of rally or Absolute Drift. |
| Marker sketch | The strokes muddy the car and would swim when it moves. |
| Table-top model | The blur hides the road you need to see. |
| Colour film | A filter rather than a style, and the closest to art of rally. |

**One box of inks.** Every colour comes from `INK` in `src/v3/look.ts`. That is what keeps the car, road, trees and signs in one picture.

**All art is made by code in this repo**: models, textures, signs, the typeface (Apice) and sounds. Nothing was downloaded. Downloads need your own OK and you were asleep, and paid image generation would have spent your money.

## Camera and road

- **The camera is tilted, not straight down.** You see the sides of cars, trees and buildings. The ground is still drawn exactly where the physics says it is: the tarmac edge on screen is where the grip ends. A test checks that nothing tall ever hides that edge.
- **The camera always looks north**, as in V1 and V2. Turning it with the car would change how the game drives.
- **Barriers are scenery.** The physics has no collisions, and I was not to change it, so you can drive through a tyre wall. Everything solid is kept off the road and out of the gravel, and parked cars stand back from the corners. If you still end up among the trees, they thin out around your car so you never lose sight of it.
- **The coast was drawn close to the road** so the sea and harbour are on screen while you race. The layout is untouched.
- **A dark groove is worn into the road along the quick way round.** The tarmac is 400 units wide and filled the picture with one pale tone. The groove breaks that up, shows a new driver where to go, and rises out of the dark in the headlights. Your own tyre marks are still the darkest thing on the road.

## Stunt Park

- **It became Capo Apice's old seaplane station**, now home to a flying circus. That gives a flat, open car park a reason to be painted concrete by the sea, and the jumps a reason to be timber.
- **The ramps are drawn exactly where the physics has them**, and the wheels follow the same height as the planks. The bounce after a landing is drawn at about half size, so the car feels heavy; how it drives is untouched.
- **A flying car trails green, cream and red**, so a spin can be read from above.
- **Gulls and beach balls are decoration.** They react to your car, slow nothing down, and other players do not see yours.

## HUD and title

- **V3 has its own printed HUD**: a race programme, a rev counter with the gear, and a postage stamp for the map. V1 and V2 keep the old one.
- **The touch buttons are in the same places and the same size in all three looks**, so switching never moves the pedals.
- **The title is a poster with the real circuit rolling by**, in the colour you are about to drive. It opens above the harbour, the prettiest stretch.

## Modes

- **New players start in V3.** Anyone who has already picked V1 or V2 keeps it.
- **V2 stands in while V3 loads**, and stays if the browser cannot run V3 (it needs WebGL 2).
- **V3 is a separate download** of about 325 kB, so it does not slow down V1 or V2.
- **Night belongs to V3.** V1 and V2 have no night, and they had to stay as they are. Turning night on also turns on the headlights.
- **If a phone takes the graphics memory back** from a page left in the background, V2 stands in and V3 rebuilds itself. The lap carries on.
- **People who ask their device for less motion** get a camera that follows and nothing else: no shake, no sway.

## The car

- **Each driver colour became a livery**, with its own stripe colour. The colour you pick is still your identity on the map and in the HUD.
- **Cars are printed lighter than the ground when they are in shade**, and keep a little warm light at night. Without that, the purple car vanished under trees and the yellow one turned olive.
- **Rubber stays on the road** instead of fading. In a very long race the oldest marks go first.

## Speed

- V3 watches its own frame rate and lowers its resolution when frames come late. If that does not help, as on a phone in battery-saving mode, it goes back to full resolution.
- It never draws more than 5.6 million pixels a frame, so very large screens are slightly softer than they could be.

## Sound

- **The engine is a model, not a recording**: six cylinders firing into modelled pipes. A recording would have been a download, and a model can follow the throttle exactly. Nobody has listened to it yet: it was checked by measurement only.
- **The two banks breathe through trumpets of different lengths.** With six alike, one tone held 76% of what you hear near the redline, closer to a whistle than a howl. It is now 38% at most.
- **V1 stays silent and V2 keeps its sound.** The mute button covers all three.
- Every sound and its licence is in `SOUNDS.md`.
