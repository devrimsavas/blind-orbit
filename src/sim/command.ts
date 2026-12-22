/**
 * What a pilot asks the ship to do. Mouse, VR controllers and the computer
 * pilot all produce this same object, so they obey the same limits.
 */
export interface ShipCommand {
  /** -1 nose down .. 1 nose up */
  pitch: number;
  /** -1 nose left .. 1 nose right */
  yaw: number;
  /** -1 roll left .. 1 roll right */
  roll: number;
  /** 0 .. 1 */
  throttle: number;
  /** 0 .. 1 */
  brake: number;
  /** Held: keeps firing as fast as the weapon allows. */
  phaser: boolean;
  torpedo: boolean;
  /** Held: moves energy into the shields, or back. */
  toShield: boolean;
  toEnergy: boolean;
  /** One-shot: true only in the update in which the key went down. */
  toggleLock: boolean;
  toggleCloak: boolean;
  hyperspace: boolean;
}

export function neutralCommand(): ShipCommand {
  return {
    pitch: 0,
    yaw: 0,
    roll: 0,
    throttle: 0,
    brake: 0,
    phaser: false,
    torpedo: false,
    toShield: false,
    toEnergy: false,
    toggleLock: false,
    toggleCloak: false,
    hyperspace: false,
  };
}

const add = (a: number, b: number) => Math.max(-1, Math.min(1, a + b));

/** Two input devices flying one ship together. */
export function mergeCommands(a: ShipCommand, b: ShipCommand): ShipCommand {
  return {
    pitch: add(a.pitch, b.pitch),
    yaw: add(a.yaw, b.yaw),
    roll: add(a.roll, b.roll),
    throttle: Math.max(a.throttle, b.throttle),
    brake: Math.max(a.brake, b.brake),
    phaser: a.phaser || b.phaser,
    torpedo: a.torpedo || b.torpedo,
    toShield: a.toShield || b.toShield,
    toEnergy: a.toEnergy || b.toEnergy,
    toggleLock: a.toggleLock || b.toggleLock,
    toggleCloak: a.toggleCloak || b.toggleCloak,
    hyperspace: a.hyperspace || b.hyperspace,
  };
}

/** True when the pilot is touching any control of this device. */
export const isUsed = (cmd: ShipCommand): boolean => Object.values(cmd).some(Boolean);
