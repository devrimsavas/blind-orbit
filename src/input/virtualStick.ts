/**
 * Turns relative mouse movement into a joystick position. The mouse moves a
 * cursor inside a unit circle; the distance from the centre is the turn rate.
 * A fast flick can only push the cursor to the rim, never spin the ship.
 */
export const DEAD_ZONE = 0.07;
const CURVE = 1.6;

/** Dead zone plus a soft curve: precise near the centre, full rate at the rim. */
export function shapeAxis(x: number, y: number, deadZone = DEAD_ZONE): { x: number; y: number } {
  const length = Math.hypot(x, y);
  if (length <= deadZone) return { x: 0, y: 0 };
  const amount = Math.min(1, (length - deadZone) / (1 - deadZone)) ** CURVE;
  return { x: (x / length) * amount, y: (y / length) * amount };
}

export class VirtualStick {
  x = 0;
  /** Positive is up. */
  y = 0;

  move(dxPixels: number, dyPixels: number, sensitivity: number): void {
    // At sensitivity 1, about 330 pixels of travel reach the rim.
    this.x += dxPixels * 0.003 * sensitivity;
    this.y -= dyPixels * 0.003 * sensitivity;
    const length = Math.hypot(this.x, this.y);
    if (length > 1) {
      this.x /= length;
      this.y /= length;
    }
  }

  center(): void {
    this.x = 0;
    this.y = 0;
  }

  read() {
    return shapeAxis(this.x, this.y);
  }
}
