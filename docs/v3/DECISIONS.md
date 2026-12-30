# V3 decisions

Calls made while building V3, and why. Change any of them: most are one number or one file.

V1, V2 and V3 at the same step of the same drive: [circuit](side-by-side-circuit.jpg), [Stunt Park](side-by-side-stunt-park.jpg), [on a phone](side-by-side-phone.jpg). V3 [by day and by night](day-and-night.jpg).

## Art direction

**V3 is a vintage Riviera racing poster.** Flat inks, a hard low sun, violet shade, and crayon grain only where two tones meet. No outlines, no glow, no blur. The circuit is a made-up headland called Capo Apice.

Turn 1 was mocked up in four styles (`style-mockups.jpg`):

| Style | Why it lost, or won |
| --- | --- |
| **Lithograph poster** | Won. The car reads at any size, it suits racing, and it does not look like art of rally or Absolute Drift. |
| Marker sketch | The strokes muddy the car and would swim when it moves. |
| Table-top model | The blur hides the road you need to see. |
| Colour film | A filter rather than a style, and the closest to art of rally. |

- **One box of inks.** Every colour comes from `INK` in `src/v3/look.ts`. That is what keeps the car, road, trees and signs in one picture.
- **All art is made by code in this repo**: models, textures, signs, the typeface (Apice) and sounds. Nothing was downloaded. Downloads need your own OK and you were asleep, and paid image generation would have spent your money.
- **The sponsors are made up, but I could not check the names.** Rondine may be a real tile maker, so here it is a bitter, and Soletto is also a town. Names are easy to change in `src/v3/signs.ts`.

## Road and camera

- **The camera is tilted, not straight down.** You see the sides of cars, trees and buildings. The ground is still drawn exactly where the physics says it is: the tarmac edge on screen is where the grip ends, and kerbs start on the far side of it. A test checks that nothing tall ever hides that edge.
- **The camera always looks north**, as in V1 and V2. Turning it with the car would change how the game drives.
- **It leads, gently.** It looks further ahead the faster you go, peers a little round the next bend, hangs back when you accelerate and runs on when you brake. The car is about as large on screen as in V2 at the same speed, with a little more road ahead round a lap.
- **The follow cam keeps the horizon in the picture**, near the top and always at the same height. Land fades into the colour of the air before it ends, which matters most in Stunt Park, where it never does.
- **The follow cam hangs on a spring**, it is not bolted to the car. It swings round a little late and never past the car, looks into a turn before it gets there, ignores a twitch of the wheel, falls back when the car leaps away and closes up when it brakes. Round a lap it shows as much road ahead as when it was bolted on.
- **The road is a warm plum grey, much darker than my first one.** A fresh pair of eyes found the first one as light as the grass, with nothing drawn on it. Now it was laid in sections and mended since, and a dark groove is worn in along the quick way round. The groove shows a new driver where to go and rises out of the dark in the headlights.
- **Every shadow on the ground is one violet ink**, over road and grass alike. Vines, hedges and small bushes throw a whole one: thinned out like a tree's, it fell apart into crumbs.
- **Trees and awnings open up round your car**, in a screen of printer's dots, so you never lose sight of it. Houses are torn instead: see below.
- **The coast was drawn close to the road** so the sea and harbour are on screen while you race. The layout is untouched.

## Running into things

- **Things you hit give way.** Tyre walls burst, boards fall flat, parasols go over, parked cars, boats and rocks are shoved out of the way, and people run in time. Houses and grandstands stay put and throw sparks.
- **Nothing heavy ever overlaps your car.** It goes the shorter way out, ahead or aside. Before that rule, parked cars lay over yours like stickers.
- **Water splashes.** Hits in the harbour throw spray and foam instead of dust, and driving in off the quay puts up a sheet of water.
- **None of it costs any speed.** The physics has no collisions, and I was not to change it. This is only how a hit looks, sounds and feels. Walls that stop a car would belong in a new level.
- **Each player sees their own mess.** When somebody else hits the tyres you see it happen, but where each tyre ends up is worked out on your machine.
- **Drive into a building and the poster tears open over your car**, down to the bare paper, so you can see your way out. Fading the roof left a muddle nobody could read. The tear runs straight from kink to kink, as paper does. One hole goes through all the houses it touches, and something of each is left standing.
- **People walk back to their place** once the road is clear. Whatever else was knocked over is put back later, once it is out of sight. A lamp that is knocked over goes out.

## The car

- **Each driver colour became a livery**, with its own stripe colour. The colour you pick is still your identity on the map and in the HUD.
- **It leans, squats and dives on springs that only the picture knows about.** They watch the physics and never feed back into it, so all three looks drive the same.
- **Brake lights are a bar across the tail**, because two small lamps could not be seen by day.
- **Cars are printed lighter than the ground when they are in shade**, and keep a little warm light at night. Without that, the purple car vanished under trees and the yellow one turned olive.
- **The ghost is an engraving**: white lines with the road showing through. A see-through car with all its colours was easily mistaken for another driver.
- **The wheels belong to the body.** They stay in their arches over a ramp and hang a little once the car is in the air.
- **Drift smoke is one sculpted plume**, rooted at both rear tyres. Separate puffs looked like cotton wool.
- **Rubber stays on the road** instead of fading. In a very long race the oldest marks go first.

## A great drift

- **It is a slide held through a right-angled corner, on the gas, and caught cleanly**, with road still ahead of you. A flick through half a corner gets a smaller answer. My first rule asked for more than any corner here has room for, so nobody would have seen it.
- **The answer comes at once**: the tail snaps straight, a last burst of smoke, a flame from the pipes, the crowd on its feet, and a word beside the car. The word does not come every time, so it stays special.
- **It scores nothing.** Lap times are the score.

## Night

- **Night belongs to V3.** V1 and V2 have no night, and they had to stay as they are. Turning it on also turns on the headlights.
- **Light is painted, not glowing**: brushed beams with a dry edge that follow the nose of the car, lamps with a pool under them, and a lighthouse that sweeps the headland.
- **A car always darkens the ground right under it.** Lamps wash out the moon's shadow, and without this the car seemed to float.

## Stunt Park

- **It became Capo Apice's old seaplane station**, now home to a flying circus. That gives a flat, open car park a reason to be painted concrete by the sea, and the jumps a reason to be timber.
- **The ground is painted for people who look down on it**: one great picture to a field, such as an octopus or a sun, with taxi lines from one to the next. The original is endless and looks the same everywhere, so this is also how you know where you are.
- **The ramps are drawn exactly where the physics has them**, and the wheels follow the same height as the planks. No part of the bodywork goes through them: the physics only knows where the middle of the car is, so V3 lifts and tips the rest until it lies on the timber. The bounce after a landing is drawn at about half size, so the car feels heavy; how it drives is untouched.
- **You see where you will land for the whole flight.** A flying car has one shadow, in its own shape and straight below it. The sun would throw a second one off to the side, and two shadows under one car looked like a mistake. At night a dark patch does the same job.
- **A flying car trails green, cream and red**, so a spin can be read from above. The ribbons are drawn as one brushstroke that comes to a point.
- **Headlights can be seen in the air during a jump.** The light on the ground starts far ahead of a flying car, and without the beams in between nothing joined the two.
- **The boards of the ramps take one flat tone each.** Grain made new timber look dirty.
- **Things and people at the edge of the pictures give way**, as they do on the circuit: crates, drums, giant skittles, a jury at its table. None of it costs speed.
- **Gulls, beach balls and the flying boat are decoration.** Gulls leave to the side of a car that comes at them, never through it. The flying boat keeps to one side of you, so only its shadow crosses the car. Other players do not see yours.

## HUD and title

- **V3 has its own printed HUD**: a race programme, a rev counter with the gear, and a postage stamp for the map. V1 and V2 keep the old one.
- **The programme folds up during a race, and the V1, V2, V3 switch stays outside it**, so the whole picture is free and the switch is always one press away.
- **The keys 1, 2 and 3 flip the look as well.** The switch cannot be in the same place in all three, because V1 and V2 had to stay as they are, and nobody wants to chase it in the middle of a corner.
- **The touch buttons are in the same places and the same size in all three looks**, so switching never moves the pedals.
- **The title is a poster**: your car, in the colour you pick, caught mid-slide from the roadside with the village behind it. It is arranged separately for each shape of screen. The letters wander by a hair, as if printed by hand, and the smoke spreads out before it would cover them. Its grain is that of the paper, the same over the whole print, and the car stands in front of its smoke. With grain of their own, the parts looked like a photo with a filter on it.
- **START ENGINES never looks disabled.** Without initials it takes you to them.

## Modes

- **New players start in V3.** Anyone who has played before stays in the look they had until they press V3.
- **V3 never shows an empty canvas.** It comes on screen with its first picture already drawn. Before that rule, slow machines showed black for a moment.
- **The first visit waits up to two and a half seconds on V3's own paper.** If V3 needs longer, V2 stands in until it is ready, and V2 stays if the browser cannot run V3 (it needs WebGL 2).
- **V3 is a separate download**, so it does not slow down V1 or V2.
- **If a phone takes the graphics memory back** from a page left in the background, V2 stands in and V3 rebuilds itself. The lap carries on.
- **People who ask their device for less motion** get a camera that follows and nothing else: no shake, no sway.

## Speed

- V3 watches its own frame rate and lowers its resolution when frames come late. If that does not help, as on a phone in battery-saving mode, it goes back to full resolution.
- It never draws more than 5.6 million pixels a frame, so very large screens are slightly softer than they could be.

## Sound

- **The engine is a model, not a recording**: six cylinders firing into modelled pipes. A recording would have been a download, and a model can follow the throttle exactly. Nobody has listened to it yet: it was checked by measurement only.
- **The two banks breathe through trumpets of different lengths.** With six alike, one tone held 76% of what you hear near the redline, closer to a whistle than a howl. It is now 38% at most.
- **V1 stays silent and V2 keeps its sound.** The mute button covers all three.
- Every sound and its licence is in `SOUNDS.md`.

## Weak spots I know of

- Gulls in Stunt Park are small at racing distance.
- Stunt Park has ten ground pictures, so one can come back after about seven seconds flat out.
- At night those pictures stay dim until your headlights reach them.
- The flying boat makes no sound.
- V3 was tested in Chrome and in Safari's engine on a Mac, never on a real phone or in Firefox. Its speed on a phone is an estimate.
