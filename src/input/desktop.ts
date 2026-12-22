import { neutralCommand, type ShipCommand } from "../sim/command";
import type { Settings } from "../settings";
import { VirtualStick } from "./virtualStick";

/** A short tap on an energy key still moves a useful portion. */
const TAP_MS = 500;

export class DesktopInput {
  private shieldUntil = 0;
  private energyUntil = 0;
  readonly stick = new VirtualStick();
  /** While flying, keys must not scroll the page or press its buttons. */
  active = false;
  private readonly keys = new Set<string>();
  /** Keys that went down since the last read. */
  private readonly pressed = new Set<string>();

  constructor(private readonly settings: Settings) {
    addEventListener("keydown", (e) => {
      if (this.active && (e.code === "Space" || e.code.startsWith("Arrow"))) {
        e.preventDefault();
      }
      if (!e.repeat) this.pressed.add(e.code);
      this.keys.add(e.code);
      if (e.code === "KeyC") this.stick.center();
    });
    addEventListener("keyup", (e) => this.keys.delete(e.code));
    // Only counts while flying; the click on a menu button is not a shot.
    addEventListener("mousedown", (e) => {
      if (document.pointerLockElement) this.keys.add(`Mouse${e.button}`);
    });
    addEventListener("mouseup", (e) => this.keys.delete(`Mouse${e.button}`));
    addEventListener("contextmenu", (e) => {
      if (document.pointerLockElement) e.preventDefault();
    });
    addEventListener("blur", () => this.reset());
    addEventListener("mousemove", (e) => {
      if (document.pointerLockElement) {
        this.stick.move(e.movementX, e.movementY, this.settings.mouseSensitivity);
      }
    });
  }

  reset(): void {
    this.keys.clear();
    this.pressed.clear();
    this.shieldUntil = this.energyUntil = 0;
    this.stick.center();
  }

  /** -1 look out of the left window, 1 out of the right one. */
  get glance(): number {
    return this.axis("ArrowRight", "ArrowLeft");
  }

  read(): ShipCommand {
    const cmd = neutralCommand();
    const s = this.stick.read();
    cmd.yaw = s.x;
    cmd.pitch = this.settings.invertPitch ? -s.y : s.y;
    cmd.roll = this.axis("KeyD", "KeyA");
    cmd.throttle = this.keys.has("KeyW") ? 1 : 0;
    cmd.brake = this.keys.has("KeyS") ? 1 : 0;
    cmd.phaser = this.keys.has("Mouse0");
    cmd.torpedo = this.keys.has("Mouse2");
    // The number row and the numeric keypad both work.
    const now = performance.now();
    if (this.pressed.has("Digit1") || this.pressed.has("Numpad1")) {
      this.shieldUntil = now + TAP_MS;
      this.energyUntil = 0;
    }
    if (this.pressed.has("Digit2") || this.pressed.has("Numpad2")) {
      this.energyUntil = now + TAP_MS;
      this.shieldUntil = 0;
    }
    cmd.toShield = this.keys.has("Digit1") || this.keys.has("Numpad1") || now < this.shieldUntil;
    cmd.toEnergy = this.keys.has("Digit2") || this.keys.has("Numpad2") || now < this.energyUntil;
    cmd.toggleLock = this.pressed.has("Space");
    cmd.toggleCloak = this.pressed.has("KeyQ");
    cmd.hyperspace = this.pressed.has("KeyE");
    this.pressed.clear();
    return cmd;
  }

  /**
   * Keyboard and mouse beside a VR headset. The head already looks around, so
   * the arrow keys steer instead. Turns are gentler, as with the controllers.
   */
  readInVr(comfort: number): ShipCommand {
    const cmd = this.read();
    cmd.yaw = Math.max(-1, Math.min(1, cmd.yaw + this.glance)) * comfort;
    const lift = this.axis("ArrowUp", "ArrowDown") * (this.settings.invertPitch ? -1 : 1);
    cmd.pitch = Math.max(-1, Math.min(1, cmd.pitch + lift)) * comfort;
    cmd.roll *= comfort;
    return cmd;
  }

  private axis(positive: string, negative: string): number {
    return Number(this.keys.has(positive)) - Number(this.keys.has(negative));
  }
}
