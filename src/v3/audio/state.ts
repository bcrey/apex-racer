import type { DrivetrainState } from '../drivetrain';

/** What the V3 sound needs to know, once per frame. Everything is 0 to 1 unless it says otherwise. */
export type RaceSoundState = {
  drivetrain: DrivetrainState;
  /** Ground speed over V2_TOP_SPEED: about 1.02 flat out. */
  speedRatio: number;
  throttle: boolean;
  brake: boolean;
  /** How sideways the car is on tarmac. */
  slide: number;
  /** How good and how long held the drift is: the tyres stop fighting and sing. */
  drift: number;
  kerb: number;
  grass: number;
  water: number;
  airborne: boolean;
  /** Nearness to the grandstand. */
  crowd: number;
  /** True when the crowd should roar. Roars once each time it turns true, at most every four seconds. */
  cheer: boolean;
  /** Nearness to the sea. */
  sea: number;
  night: number;
  /** False before the race and after a crash: engine off, tyres silent. */
  running: boolean;
};

const unit = (x: number) => (x > 0 ? Math.min(1, x) : 0);

/** The flat, plain message the audio kernel is sent. */
export function toFrame(state: RaceSoundState) {
  const { drivetrain } = state;
  return {
    rpm: drivetrain.rpm,
    load: drivetrain.load,
    throttle: drivetrain.throttle,
    cranking: drivetrain.cranking,
    /** Ignition off: on the limiter, or between gears on the way up. */
    cut: drivetrain.limiter || (drivetrain.shifting && drivetrain.load === 0),
    wheelspin: drivetrain.wheelspin,
    pops: drivetrain.pops,
    popStrength: drivetrain.popStrength,
    shiftUps: drivetrain.shiftUps,
    shiftDowns: drivetrain.shiftDowns,
    speed: Math.min(1.1, Math.max(0, state.speedRatio || 0)),
    brake: state.brake,
    slide: unit(state.slide),
    drift: unit(state.drift),
    kerb: unit(state.kerb),
    grass: unit(state.grass),
    water: unit(state.water),
    airborne: state.airborne,
    crowd: unit(state.crowd),
    cheer: state.cheer,
    sea: unit(state.sea),
    night: unit(state.night),
    running: state.running,
    /** The first frame after a pause: counters may have run on without the kernel. */
    fresh: false,
  };
}

export type SoundFrame = ReturnType<typeof toFrame>;
