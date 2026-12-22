import { neutralCommand, type ShipCommand } from "../sim/command";
import type { Settings } from "../settings";
import { VirtualStick } from "./virtualStick";

export class DesktopInput {
  readonly stick = new VirtualStick();
  private readonly keys = new Set<string>();

  constructor(private readonly settings: Settings) {
    addEventListener("keydown", (e) => {
      if (document.pointerLockElement && (e.code === "Space" || e.code.startsWith("Arrow"))) {
        e.preventDefault();
      }
      this.keys.add(e.code);
      if (e.code === "KeyC") this.stick.center();
    });
    addEventListener("keyup", (e) => this.keys.delete(e.code));
    addEventListener("blur", () => this.reset());
    addEventListener("mousemove", (e) => {
      if (document.pointerLockElement) {
        this.stick.move(e.movementX, e.movementY, this.settings.mouseSensitivity);
      }
    });
  }

  reset(): void {
    this.keys.clear();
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
    return cmd;
  }

  private axis(positive: string, negative: string): number {
    return Number(this.keys.has(positive)) - Number(this.keys.has(negative));
  }
}
