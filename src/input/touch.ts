import { neutralCommand, type ShipCommand } from "../sim/command";
import type { KeyState, PanelState } from "../view/dashboard";
import { holdSpeed } from "./cruise";
import type { VirtualStick } from "./virtualStick";

/** Finger travel in pixels from the centre of the stick to its rim. */
const STICK_RADIUS = 58;
/** A short tap on an energy key still moves a useful portion. */
const TAP_MS = 500;
const START_SPEED = 0.4;

type Button = "phaser" | "torpedo" | "lock" | "cloak" | "hyper" | "shield" | "energy";

/**
 * Two thumbs on a phone: the left one steers with a stick that appears where
 * it touches, the right one fires. The speed lever stays where it is put.
 */
export class TouchPad {
  private readonly stickView: HTMLElement;
  private readonly knob: HTMLElement;
  private readonly lever: HTMLElement;
  private readonly buttons = new Map<Button, HTMLElement>();
  private readonly held = new Set<Button>();
  /** Buttons that went down since the last read. */
  private readonly pressed = new Set<Button>();
  private stickPointer?: number;
  private readonly origin = { x: 0, y: 0 };
  private speed = START_SPEED;
  private shieldUntil = 0;
  private energyUntil = 0;

  constructor(
    private readonly root: HTMLElement,
    private readonly stick: VirtualStick,
    onPause: () => void,
  ) {
    const part = (name: string) => root.querySelector<HTMLElement>(name)!;
    this.stickView = part(".stick");
    this.knob = part(".knob");
    this.lever = part(".lever");
    this.bindStick(part(".steer"));
    this.bindLever();
    for (const element of root.querySelectorAll<HTMLElement>("[data-key]")) this.bindButton(element);
    part(".pause").addEventListener("click", onPause);
    // No magnifier, no selection, no menu under a resting thumb.
    for (const type of ["touchstart", "contextmenu"]) {
      root.addEventListener(
        type,
        (e) => {
          if (!(e.target as Element).closest(".pause")) e.preventDefault();
        },
        { passive: false },
      );
    }
    this.showLever();
  }

  get active(): boolean {
    return !this.root.hidden;
  }

  show(visible: boolean): void {
    this.root.hidden = !visible;
    this.releaseStick();
    this.held.clear();
    this.pressed.clear();
    this.shieldUntil = this.energyUntil = 0;
    for (const element of this.buttons.values()) element.classList.remove("down");
  }

  /** Steering is not part of it: the thumb moves the same stick as the mouse. */
  read(forwardSpeed: number, speed: number): ShipCommand {
    const cmd = neutralCommand();
    Object.assign(cmd, holdSpeed(this.speed, forwardSpeed, speed));
    cmd.phaser = this.held.has("phaser") || this.pressed.has("phaser");
    cmd.torpedo = this.pressed.has("torpedo");
    cmd.toggleLock = this.pressed.has("lock");
    cmd.toggleCloak = this.pressed.has("cloak");
    cmd.hyperspace = this.pressed.has("hyper");
    const now = performance.now();
    if (this.pressed.has("shield")) {
      this.shieldUntil = now + TAP_MS;
      this.energyUntil = 0;
    }
    if (this.pressed.has("energy")) {
      this.energyUntil = now + TAP_MS;
      this.shieldUntil = 0;
    }
    cmd.toShield = this.held.has("shield") || now < this.shieldUntil;
    cmd.toEnergy = this.held.has("energy") || now < this.energyUntil;
    this.pressed.clear();
    return cmd;
  }

  /** Lights the buttons like the keys of the cockpit. */
  showState({ weapons, toShield, toEnergy }: PanelState): void {
    const [phaser, torpedo, lock, cloak, hyper] = weapons;
    const states: Record<Button, KeyState> = {
      phaser, torpedo, lock, cloak, hyper, shield: toShield, energy: toEnergy,
    };
    for (const [name, element] of this.buttons) {
      if (element.dataset.state !== states[name]) element.dataset.state = states[name];
    }
  }

  private bindStick(area: HTMLElement): void {
    area.addEventListener("pointerdown", (e) => {
      if (this.stickPointer !== undefined) return;
      this.stickPointer = e.pointerId;
      area.setPointerCapture(e.pointerId);
      this.origin.x = e.clientX;
      this.origin.y = e.clientY;
      this.stickView.style.left = `${e.clientX}px`;
      this.stickView.style.top = `${e.clientY}px`;
      this.stickView.classList.add("held");
    });
    area.addEventListener("pointermove", (e) => {
      if (e.pointerId !== this.stickPointer) return;
      let x = (e.clientX - this.origin.x) / STICK_RADIUS;
      let y = (this.origin.y - e.clientY) / STICK_RADIUS;
      const length = Math.max(1, Math.hypot(x, y));
      x /= length;
      y /= length;
      this.stick.x = x;
      this.stick.y = y;
      this.knob.style.transform = `translate(${x * STICK_RADIUS}px, ${-y * STICK_RADIUS}px)`;
    });
    for (const type of ["pointerup", "pointercancel"] as const) {
      area.addEventListener(type, (e) => {
        if (e.pointerId === this.stickPointer) this.releaseStick();
      });
    }
  }

  private releaseStick(): void {
    this.stickPointer = undefined;
    this.stick.center();
    this.knob.style.transform = "";
    this.stickView.style.left = this.stickView.style.top = "";
    this.stickView.classList.remove("held");
  }

  private bindLever(): void {
    const move = (e: PointerEvent) => {
      const { top, height } = this.lever.querySelector(".track")!.getBoundingClientRect();
      this.speed = Math.min(1, Math.max(0, 1 - (e.clientY - top) / height));
      this.showLever();
    };
    this.lever.addEventListener("pointerdown", (e) => {
      this.lever.setPointerCapture(e.pointerId);
      move(e);
    });
    this.lever.addEventListener("pointermove", (e) => {
      if (this.lever.hasPointerCapture(e.pointerId)) move(e);
    });
  }

  private showLever(): void {
    this.lever.style.setProperty("--speed", String(this.speed));
  }

  private bindButton(element: HTMLElement): void {
    const name = element.dataset.key as Button;
    this.buttons.set(name, element);
    element.addEventListener("pointerdown", (e) => {
      element.setPointerCapture(e.pointerId);
      element.classList.add("down");
      this.held.add(name);
      this.pressed.add(name);
    });
    for (const type of ["pointerup", "pointercancel"] as const) {
      element.addEventListener(type, () => {
        element.classList.remove("down");
        this.held.delete(name);
      });
    }
  }
}
