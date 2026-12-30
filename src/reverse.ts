// Reverse gear. Keep the brake down: a second after the car has stopped it backs
// up, and stays in reverse until the gas is pressed. For the impatient, tapping
// the brake twice and keeping it down does without the second. Kept apart from
// physics.ts, which drives the car whenever it is not in reverse, so forward
// driving, lap times and ghosts are what they always were.
import { isOnCircuit, type CarState, type DriveInput, type StepInfo, type SurfaceTest } from './physics';

/** The longest a press can last and still be a tap, and the longest wait for the next, in physics steps. */
const TAP_STEPS = 15;
const GAP_STEPS = 18;
/** Slower than this, in units per step, the car has stopped. */
const STOPPED = 0.5;
/** How long the brake has to stay down on a car that has stopped, in physics steps. */
const WAIT_STEPS = 60;

export type Gearbox = {
  reverse: boolean;
  /** This press of the brake is the second of two quick ones. */
  armed: boolean;
  held: boolean;
  /** Steps since the brake last went down or came up. */
  since: number;
  /** The press before was short enough to be a tap. */
  tapped: boolean;
  /** Steps the brake has been down with the car at a stop. */
  waited: number;
};

export function createGearbox(): Gearbox {
  return { reverse: false, armed: false, held: false, since: 0, tapped: false, waited: 0 };
}

/**
 * Works the gear lever for one step, before the car moves. Returns what the
 * pedals now do: in reverse the brake is what drives the car, and the gas stops
 * it, then goes back to first.
 */
export function shiftGear(box: Gearbox, input: DriveInput, car: CarState, isAirborne = false): DriveInput {
  box.since++;
  if (input.brake !== box.held) {
    if (input.brake) box.armed = box.tapped && box.since <= GAP_STEPS;
    else box.tapped = box.since <= TAP_STEPS;
    if (!input.brake) box.armed = false;
    box.held = input.brake;
    box.since = 0;
  }
  if (input.gas) box.armed = false;
  const stopped = !isAirborne && Math.hypot(car.vx, car.vy) <= STOPPED;
  box.waited = stopped && input.brake && !input.gas ? box.waited + 1 : 0;

  if (box.reverse) {
    const speed = car.vx * Math.cos(car.angle) + car.vy * Math.sin(car.angle);
    if (input.gas && speed > -STOPPED && !isAirborne) box.reverse = false;
  } else if (stopped && (box.armed || box.waited > WAIT_STEPS)) {
    box.reverse = true;
  }
  return box.reverse ? { gas: input.brake && !input.gas, brake: input.gas, steer: input.steer } : input;
}

/**
 * Advances a car in reverse by one physics step: the grip, drag and brakes of
 * stepCar, with a third of its top speed and no handbrake slides.
 */
export function stepReverse(c: CarState, input: DriveInput, isOnSurface: SurfaceTest = isOnCircuit): StepInfo {
  const steer = Math.sign(input.steer);
  const forwardX = Math.cos(c.angle);
  const forwardY = Math.sin(c.angle);
  const rightX = -forwardY;
  const rightY = forwardX;
  const speed = c.vx * forwardX + c.vy * forwardY;
  const lateralSpeed = c.vx * rightX + c.vy * rightY;
  const isOnTrack = isOnSurface(c);

  let push = 0;
  // A little more on the grass, where there is a lot more drag: backing out of it is what this is for
  if (input.gas) push -= isOnTrack ? 0.2 : 0.25;
  if (input.brake) push -= Math.sign(speed) * Math.min(Math.abs(speed), isOnTrack ? 0.8 : 0.4);
  c.vx += forwardX * push;
  c.vy += forwardY * push;

  // The nose swings the other way when backing up, as in any car
  if (Math.abs(speed) > 0.5) c.angle += 0.05 * Math.sign(speed) * steer;

  const slip = lateralSpeed * (isOnTrack ? 0.15 : 0.05);
  const drag = isOnTrack ? 0.97 : 0.9;
  c.vx = (c.vx - rightX * slip) * drag;
  c.vy = (c.vy - rightY * slip) * drag;
  c.x += c.vx;
  c.y += c.vy;

  return { speed, lateralSpeed, isOnTrack, isDrifting: false, forwardX, forwardY, rightX, rightY };
}
