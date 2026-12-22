import { neutralCommand, type ShipCommand } from "../sim/command";
import type { Settings } from "../settings";
import { shapeAxis } from "./virtualStick";

/** Slower turning in the headset: the most effective cure for motion sickness. */
export const COMFORT = 0.65;
const STICK_DEAD_ZONE = 0.15;

// xr-standard button order.
const TRIGGER = 0;
const GRIP = 1;
const LOWER = 4;
const UPPER = 5;

const held = new Set<string>();

/** True only in the frame in which the button goes down. */
function justPressed(id: string, isDown: boolean): boolean {
  const fresh = isDown && !held.has(id);
  if (isDown) held.add(id);
  else held.delete(id);
  return fresh;
}

/** Reads Quest-style controllers (xr-standard mapping: thumbstick on axes 2 and 3). */
export function readVrCommand(session: XRSession, settings: Settings): ShipCommand {
  const cmd = neutralCommand();
  for (const source of session.inputSources) {
    const axes = source.gamepad?.axes;
    if (!axes || axes.length < 4) continue;
    const down = (i: number) => source.gamepad?.buttons[i]?.pressed ?? false;
    const stick = shapeAxis(axes[2], -axes[3], STICK_DEAD_ZONE);
    if (source.handedness === "right") {
      cmd.yaw = stick.x * COMFORT;
      cmd.pitch = stick.y * COMFORT * (settings.invertPitch ? -1 : 1);
      cmd.phaser = down(TRIGGER);
      cmd.toEnergy = down(GRIP);
      cmd.toggleLock = justPressed("A", down(LOWER));
      cmd.toggleCloak = justPressed("B", down(UPPER));
    } else if (source.handedness === "left") {
      cmd.roll = stick.x * COMFORT;
      cmd.throttle = Math.max(0, stick.y);
      cmd.brake = Math.max(0, -stick.y);
      cmd.torpedo = down(TRIGGER);
      cmd.toShield = down(GRIP);
      cmd.hyperspace = justPressed("X", down(LOWER));
    }
  }
  return cmd;
}

/** The Y button switches the sound on and off. */
export function wantsSoundToggle(session: XRSession): boolean {
  for (const source of session.inputSources) {
    if (source.handedness === "left" && source.gamepad) {
      return justPressed("Y", source.gamepad.buttons[UPPER]?.pressed ?? false);
    }
  }
  return false;
}

/** A short buzz in one controller. */
export function vibrate(session: XRSession, hand: XRHandedness, strength: number): void {
  for (const source of session.inputSources) {
    if (source.handedness !== hand) continue;
    void source.gamepad?.hapticActuators?.[0]?.pulse(Math.min(1, strength), 30 + 90 * strength);
  }
}

/** Pressing the right thumbstick asks to be put back into the pilot seat. */
export function wantsRecenter(session: XRSession): boolean {
  for (const source of session.inputSources) {
    if (source.handedness === "right" && source.gamepad?.buttons[3]?.pressed) return true;
  }
  return false;
}

/**
 * Returns a reference space whose origin is the pilot's current head position,
 * facing where the pilot looks now. Only the heading counts, not the head tilt.
 * Null while the headset has no tracking yet.
 */
export function seatPilot(frame: XRFrame, base: XRReferenceSpace): XRReferenceSpace | null {
  const pose = frame.getViewerPose(base);
  if (!pose) return null;
  const { position, orientation: q } = pose.transform;
  // Heading of the view direction (-Z) in the horizontal plane.
  const heading = Math.atan2(2 * (q.x * q.z + q.w * q.y), 1 - 2 * (q.x * q.x + q.y * q.y));
  return base.getOffsetReferenceSpace(
    new XRRigidTransform(
      { x: position.x, y: position.y, z: position.z },
      { x: 0, y: Math.sin(heading / 2), z: 0, w: Math.cos(heading / 2) },
    ),
  );
}
