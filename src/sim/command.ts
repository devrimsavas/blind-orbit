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
