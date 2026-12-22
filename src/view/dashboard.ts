import {
  AdditiveBlending,
  CanvasTexture,
  CircleGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  SRGBColorSpace,
} from "three";
import {
  BUTTON_STEP,
  BUTTON_Y,
  DASH_FRAME,
  GAUGE_HEIGHT,
  GAUGE_WIDTH,
  GAUGE_X,
  GAUGE_Y,
  NAV_Y,
  TRANSFER_HEIGHT,
  TRANSFER_WIDTH,
} from "./dashboardLayout";
import type { Instruments } from "./instruments";

const show = (texture: CanvasTexture | null) => new MeshBasicMaterial({ map: texture, toneMapped: false });

export type KeyState = "ready" | "active" | "off";

export interface Screens {
  group: Group;
  update(panel: PanelState, vr: boolean, time: number): void;
}

export interface PanelState {
  /** The five weapon keys, left to right. */
  weapons: KeyState[];
  toShield: KeyState;
  toEnergy: KeyState;
}

/** The parts that change: screens and weapon buttons, in the dashboard's frame. */
export function buildScreens(instruments: Instruments): Screens {
  const group = new Group();
  group.applyMatrix4(DASH_FRAME);

  const place = (mesh: Mesh, x: number, y: number, z: number) => {
    mesh.position.set(x, y, z);
    group.add(mesh);
  };
  place(new Mesh(new CircleGeometry(0.149, 96), show(instruments.nav.texture)), 0, NAV_Y, 0.02);
  const gauge = new PlaneGeometry(GAUGE_WIDTH, GAUGE_HEIGHT);
  place(new Mesh(gauge, show(instruments.shield.texture)), -GAUGE_X, GAUGE_Y, 0.02);
  place(new Mesh(gauge, show(instruments.energy.texture)), GAUGE_X, GAUGE_Y, 0.02);

  // A faint slanted reflection makes the screens read as glass.
  const glass = new MeshBasicMaterial({
    map: reflectionTexture(),
    transparent: true,
    opacity: 0.16,
    depthWrite: false,
    blending: AdditiveBlending,
  });
  place(new Mesh(new CircleGeometry(0.149, 96), glass), 0, NAV_Y, 0.026);
  place(new Mesh(gauge, glass), -GAUGE_X, GAUGE_Y, 0.026);
  place(new Mesh(gauge, glass), GAUGE_X, GAUGE_Y, 0.026);

  const weaponKeys = BUTTONS.map(({ label, draw, desktop, vr }, i) => {
    const material = show(null);
    const key = new Mesh(new PlaneGeometry(0.068, 0.068), material);
    place(key, (i - 2) * BUTTON_STEP, BUTTON_Y, 0.057);
    const faces = (hint: string) => keyFaces((colors) => buttonTexture(label, draw, hint, colors));
    return { material, desktop: faces(desktop), vr: faces(vr) };
  });

  const transferKey = (x: number, digit: string, vrHint: string, target: string) => {
    const material = show(null);
    const key = new Mesh(new PlaneGeometry(TRANSFER_WIDTH, TRANSFER_HEIGHT), material);
    place(key, x, BUTTON_Y, 0.057);
    // Three frames, so the arrows run while energy is flowing.
    const frames = (hint: string) =>
      [0, 1, 2].map((step) => keyFaces((colors) => transferTexture(hint, target, step, colors)));
    return { material, desktop: frames(digit), vr: frames(vrHint) };
  };
  const shieldKey = transferKey(-GAUGE_X - 0.012, "1", "L", "SHIELD");
  const energyKey = transferKey(GAUGE_X + 0.012, "2", "R", "ENERGY");

  return {
    group,
    update({ weapons, toShield, toEnergy }, vr, time) {
      const mode = vr ? "vr" : "desktop";
      weapons.forEach((state, i) => {
        weaponKeys[i].material.map = weaponKeys[i][mode][state];
      });
      const step = Math.floor(time * 9) % 3;
      shieldKey.material.map = shieldKey[mode][toShield === "active" ? step : 2][toShield];
      energyKey.material.map = energyKey[mode][toEnergy === "active" ? step : 2][toEnergy];
    },
  };
}

interface KeyColors {
  top: string;
  bottom: string;
  ink: string;
}

const KEY_COLORS: Record<KeyState, KeyColors> = {
  ready: { top: "#0a3550", bottom: "#04131f", ink: "#3ff2ff" },
  active: { top: "#ffe23d", bottom: "#ff9d00", ink: "#000000" },
  off: { top: "#1a222c", bottom: "#0b0f15", ink: "#5c6d7e" },
};

function keyFaces(paint: (colors: KeyColors) => CanvasTexture): Record<KeyState, CanvasTexture> {
  return {
    ready: paint(KEY_COLORS.ready),
    active: paint(KEY_COLORS.active),
    off: paint(KEY_COLORS.off),
  };
}

function canvasTexture(width: number, height: number, paint: (ctx: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  paint(canvas.getContext("2d")!);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function reflectionTexture(): CanvasTexture {
  return canvasTexture(128, 128, (ctx) => {
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, 128, 128);
    ctx.fillStyle = "#9fdcff";
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(88, 0);
    ctx.lineTo(20, 128);
    ctx.lineTo(0, 128);
    ctx.fill();
  });
}

type Draw = (ctx: CanvasRenderingContext2D) => void;

const line = (ctx: CanvasRenderingContext2D, ...points: number[]) => {
  ctx.beginPath();
  ctx.moveTo(points[0], points[1]);
  for (let i = 2; i < points.length; i += 2) ctx.lineTo(points[i], points[i + 1]);
  ctx.stroke();
};

const ring = (ctx: CanvasRenderingContext2D, radius: number, from = 0, to = Math.PI * 2) => {
  ctx.beginPath();
  ctx.arc(80, 62, radius, from, to);
  ctx.stroke();
};

/** Icons are drawn inside a 160 x 160 key, centred on (80, 62). */
const BUTTONS: { label: string; desktop: string; vr: string; draw: Draw }[] = [
  {
    label: "PHASER",
    desktop: "LMB",
    vr: "RT",
    draw: (ctx) => {
      line(ctx, 30, 62, 130, 62);
      line(ctx, 104, 40, 130, 62, 104, 84);
    },
  },
  {
    label: "TORPEDO",
    desktop: "RMB",
    vr: "LT",
    draw: (ctx) => {
      ctx.beginPath();
      ctx.arc(94, 62, 20, 0, Math.PI * 2);
      ctx.fill();
      line(ctx, 28, 62, 62, 62);
      line(ctx, 40, 42, 68, 42);
      line(ctx, 40, 82, 68, 82);
    },
  },
  {
    label: "LOCK",
    desktop: "SPC",
    vr: "A",
    draw: (ctx) => {
      ring(ctx, 26);
      line(ctx, 80, 20, 80, 46);
      line(ctx, 80, 78, 80, 104);
      line(ctx, 38, 62, 64, 62);
      line(ctx, 96, 62, 122, 62);
    },
  },
  {
    label: "CLOAK",
    desktop: "Q",
    vr: "B",
    draw: (ctx) => {
      ctx.setLineDash([14, 13]);
      ring(ctx, 36);
      ctx.setLineDash([]);
      line(ctx, 80, 42, 98, 78, 62, 78, 80, 42);
    },
  },
  {
    label: "HYPER",
    desktop: "E",
    vr: "X",
    draw: (ctx) => {
      ring(ctx, 38, 0.4, 4.4);
      ring(ctx, 21, 3.4, 7.6);
    },
  },
];

function paintKey(ctx: CanvasRenderingContext2D, w: number, h: number, colors: KeyColors): void {
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, colors.top);
  g.addColorStop(1, colors.bottom);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = ctx.fillStyle = colors.ink;
}

const FONT = "'Arial Black', Impact, system-ui, sans-serif";

/** `hint` is the key or controller button that triggers it. */
function buttonTexture(label: string, draw: Draw, hint: string, colors: KeyColors): CanvasTexture {
  return canvasTexture(160, 160, (ctx) => {
    paintKey(ctx, 160, 160, colors);
    ctx.lineWidth = 9;
    ctx.lineJoin = "round";
    ctx.save();
    // Leave the top line to the hint.
    ctx.translate(80, 75);
    ctx.scale(0.72, 0.72);
    ctx.translate(-80, -62);
    draw(ctx);
    ctx.restore();
    ctx.textAlign = "center";
    ctx.font = `900 28px ${FONT}`;
    ctx.fillText(label, 80, 146, 150);
    ctx.font = `900 30px ${FONT}`;
    ctx.fillText(hint, 80, 34, 150);
  });
}

/** Wide key: a big key cap, running arrows and the name of what it fills. */
function transferTexture(hint: string, target: string, step: number, colors: KeyColors): CanvasTexture {
  return canvasTexture(400, 176, (ctx) => {
    paintKey(ctx, 400, 176, colors);
    ctx.lineWidth = 10;
    ctx.strokeRect(18, 20, 118, 136);
    ctx.textAlign = "center";
    ctx.font = `900 108px ${FONT}`;
    ctx.fillText(hint, 77, 127, 100);
    for (let i = 0; i < 3; i++) {
      ctx.globalAlpha = i <= step ? 1 : 0.25;
      const x = 178 + i * 68;
      ctx.beginPath();
      ctx.moveTo(x, 78);
      ctx.lineTo(x + 28, 26);
      ctx.lineTo(x + 56, 78);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.font = `900 54px ${FONT}`;
    ctx.fillText(target, 270, 146, 236);
  });
}
