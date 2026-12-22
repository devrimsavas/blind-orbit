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
import { BUTTON_STEP, BUTTON_Y, DASH_FRAME, GAUGE_X, NAV_Y } from "./dashboardLayout";
import type { Instruments } from "./instruments";

const show = (texture: CanvasTexture) => new MeshBasicMaterial({ map: texture, toneMapped: false });

/** The parts that change: screens and weapon buttons, in the dashboard's frame. */
export function buildScreens(instruments: Instruments): Group {
  const group = new Group();
  group.applyMatrix4(DASH_FRAME);

  const place = (mesh: Mesh, x: number, y: number, z: number) => {
    mesh.position.set(x, y, z);
    group.add(mesh);
  };
  place(new Mesh(new CircleGeometry(0.149, 40), show(instruments.nav.texture)), 0, NAV_Y, 0.02);
  const gauge = new PlaneGeometry(0.172, 0.267);
  place(new Mesh(gauge, show(instruments.speed.texture)), -GAUGE_X, -0.005, 0.02);
  place(new Mesh(gauge, show(instruments.altitude.texture)), GAUGE_X, -0.005, 0.02);

  // A faint slanted reflection makes the screens read as glass.
  const glass = new MeshBasicMaterial({
    map: reflectionTexture(),
    transparent: true,
    opacity: 0.16,
    depthWrite: false,
    blending: AdditiveBlending,
  });
  place(new Mesh(new CircleGeometry(0.149, 40), glass), 0, NAV_Y, 0.026);
  place(new Mesh(gauge, glass), -GAUGE_X, -0.005, 0.026);
  place(new Mesh(gauge, glass), GAUGE_X, -0.005, 0.026);

  BUTTONS.forEach(({ label, draw }, i) => {
    const key = new Mesh(new PlaneGeometry(0.068, 0.068), show(buttonTexture(label, draw)));
    place(key, (i - 2) * BUTTON_STEP, BUTTON_Y, 0.057);
  });
  return group;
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
const BUTTONS: { label: string; draw: Draw }[] = [
  {
    label: "PHASER",
    draw: (ctx) => {
      line(ctx, 30, 62, 130, 62);
      line(ctx, 104, 40, 130, 62, 104, 84);
    },
  },
  {
    label: "TORPEDO",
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
    draw: (ctx) => {
      ctx.setLineDash([14, 13]);
      ring(ctx, 36);
      ctx.setLineDash([]);
      line(ctx, 80, 42, 98, 78, 62, 78, 80, 42);
    },
  },
  {
    label: "HYPER",
    draw: (ctx) => {
      ring(ctx, 38, 0.4, 4.4);
      ring(ctx, 21, 3.4, 7.6);
    },
  },
];

/** Weapon keys stay dim until their systems are installed. */
function buttonTexture(label: string, draw: Draw): CanvasTexture {
  return canvasTexture(160, 160, (ctx) => {
    const g = ctx.createLinearGradient(0, 0, 0, 160);
    g.addColorStop(0, "#1f3044");
    g.addColorStop(1, "#0b131d");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 160, 160);
    ctx.strokeStyle = ctx.fillStyle = "#86a8c6";
    ctx.lineWidth = 9;
    ctx.lineJoin = "round";
    draw(ctx);
    ctx.font = "900 29px 'Arial Black', Impact, system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(label, 80, 142, 148);
  });
}
