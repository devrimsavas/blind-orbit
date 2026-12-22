import {
  BufferGeometry,
  CanvasTexture,
  CircleGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  RingGeometry,
  SRGBColorSpace,
  Vector3,
} from "three";
import { HIT_RADIUS, PHASER_RANGE } from "../sim/constants";

const DISTANCE = 12;
/** Beyond this angle the target counts as outside the windscreen. */
const VIEW_ANGLE = 0.52;
const ARROW_RADIUS = 3.7;
const BANNER_INSIDE = 2.5;
const BANNER_OUTSIDE = 4.1;
const FONT = "'Arial Black', Impact, system-ui, sans-serif";
const CENTER = new Vector3();
/** The green of aircraft head-up displays, and the amber they warn with. */
const GREEN = 0x16d556;
const AMBER = 0xffa000;
/** Windscreen radius within which the mouse moves the stick cursor. */
const STICK_RANGE = 2.6;
const CURSOR_RADIUS = 0.13;
/** The line to the cursor starts here, clear of the gun symbol. */
const LINE_START = 0.58;

export interface TargetInfo {
  /** Direction to the target in the ship frame. */
  position: Vector3;
  /** Where to aim a torpedo, in the ship frame. */
  lead: Vector3;
  distance: number;
  /** False while the planet is in the way. */
  inSight: boolean;
}

const flat = (color: number) =>
  new MeshBasicMaterial({
    color,
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
    side: DoubleSide,
    toneMapped: false,
  });

/** Dark edge behind the markers: keeps them readable in front of bright planets. */
const OUTLINE = 0.014;
const dark = new MeshBasicMaterial({
  color: 0x00060c,
  transparent: true,
  opacity: 0.6,
  depthWrite: false,
  side: DoubleSide,
});

function outlined(shape: BufferGeometry, edge: BufferGeometry, material: MeshBasicMaterial, shadow = dark): Mesh {
  const mesh = new Mesh(shape, material);
  const behind = new Mesh(edge, shadow);
  // Drawn before every marker, so no outline ever covers a neighbour.
  behind.renderOrder = -0.5;
  mesh.add(behind);
  return mesh;
}

/** A line of even thickness through the given points, with clean corners. */
function strip(points: [number, number][], width: number): BufferGeometry {
  const sides: number[] = [];
  const faces: number[] = [];
  points.forEach(([x, y], i) => {
    const [ax, ay] = points[Math.max(0, i - 1)];
    const [bx, by] = points[Math.min(points.length - 1, i + 1)];
    const before = Math.atan2(y - ay, x - ax);
    const after = Math.atan2(by - y, bx - x);
    const from = i === 0 ? after : before;
    const to = i === points.length - 1 ? before : after;
    const normal = (from + to) / 2 + Math.PI / 2;
    const half = width / 2 / Math.cos((to - from) / 2);
    const dx = Math.cos(normal) * half;
    const dy = Math.sin(normal) * half;
    sides.push(x + dx, y + dy, 0, x - dx, y - dy, 0);
    if (i > 0) faces.push(2 * i - 2, 2 * i - 1, 2 * i, 2 * i, 2 * i - 1, 2 * i + 1);
  });
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(sides, 3));
  g.setIndex(faces);
  return g;
}

/** Four arcs of a circle that can fade; `turn` rotates the gaps between them. */
function arcs(radius: number, width: number, length: number, turn: number, material: MeshBasicMaterial) {
  const group = new Group();
  const shadow = dark.clone();
  const fade = (opacity: number) => {
    group.visible = opacity > 0.02;
    material.opacity = opacity;
    shadow.opacity = opacity * dark.opacity;
  };
  for (let i = 0; i < 4; i++) {
    const middle = turn + (i * Math.PI) / 2;
    const ring = (extra: number) =>
      new RingGeometry(
        radius - width / 2 - extra,
        radius + width / 2 + extra,
        24,
        1,
        middle - length / 2 - extra / radius,
        length + (2 * extra) / radius,
      );
    group.add(outlined(ring(0), ring(OUTLINE), material, shadow));
  }
  return { group, fade };
}

/** Everything projected onto the windscreen, in the ship frame. */
export class Hud extends Group {
  private readonly reticle = new Group();
  private readonly hitMark = new Group();
  private readonly hitMaterial = flat(0xffffff);
  private hitLevel = 0;
  private kick = 0;
  /** Colour of the whole gun sight: green, or amber when a shot would hit. */
  private readonly sight = flat(GREEN);
  /** Closes around the gun symbol when it is time to fire. */
  private readonly clamp = arcs(0.62, 0.036, 0.95, Math.PI / 4, flat(AMBER));
  private closed = 0;
  /** The enemy itself is in the gun symbol, not just the point to lead it. */
  private centered = false;
  /** Where the mouse holds the stick: limit, line and cursor. */
  private readonly aim = new Group();
  private readonly rim = flat(GREEN);
  private readonly stickRim = arcs(STICK_RANGE, 0.024, 0.6, 0, this.rim);
  private calm = GREEN;
  private readonly stickLine = new Group();
  private readonly cursor = new Group();
  private readonly drift = new Group();
  private readonly bracket = new Group();
  private readonly corners = new Group();
  private readonly lead = new Group();
  private readonly arrow = new Group();
  private readonly label = textPlane(256, 80, 1.6);
  private readonly banner = textPlane(1024, 300, 8.6);
  private labelText = "";
  private bannerText = "";

  constructor() {
    super();
    const white = flat(0xffffff);
    const yellow = flat(0xffd500);
    const bar = (parent: Group, material: MeshBasicMaterial, x: number, y: number, w: number, h: number) => {
      const edge = new PlaneGeometry(w + 2 * OUTLINE, h + 2 * OUTLINE);
      const mesh = outlined(new PlaneGeometry(w, h), edge, material);
      mesh.position.set(x, y, 0);
      parent.add(mesh);
    };

    // Gun symbol as in a fighter: a flat W whose middle tip is the aiming point.
    const reticle = this.reticle;
    const w: [number, number][] = [
      [-0.5, 0], [-0.24, 0], [-0.12, -0.15], [0, 0], [0.12, -0.15], [0.24, 0], [0.5, 0],
    ];
    const wide: [number, number][] = [[-0.5 - OUTLINE, 0], ...w.slice(1, -1), [0.5 + OUTLINE, 0]];
    reticle.add(outlined(strip(w, 0.04), strip(wide, 0.04 + 2 * OUTLINE), this.sight));
    bar(reticle, this.sight, 0, 0.34, 0.04, 0.18);
    reticle.add(this.clamp.group);
    reticle.position.z = -DISTANCE;

    // Hit confirmation: four diagonal strokes around the reticle.
    for (const x of [-1, 1]) {
      for (const y of [-1, 1]) {
        const stroke = new Mesh(new PlaneGeometry(0.42, 0.1), this.hitMaterial);
        stroke.position.set(x * 0.46, y * 0.46, 0);
        stroke.rotation.z = (x * y * Math.PI) / 4;
        this.hitMark.add(stroke);
      }
    }
    this.hitMark.position.z = -DISTANCE;
    this.add(this.hitMark);

    // Virtual stick: a cursor tied to the gun symbol, inside the circle it cannot leave.
    bar(this.stickLine, this.sight, 0.5, 0, 1, 0.027);
    this.cursor.add(
      outlined(
        new RingGeometry(CURSOR_RADIUS - 0.028, CURSOR_RADIUS, 32),
        new RingGeometry(CURSOR_RADIUS - 0.028 - OUTLINE, CURSOR_RADIUS + OUTLINE, 32),
        this.sight,
      ),
    );
    this.aim.add(this.stickRim.group, this.stickLine, this.cursor);
    this.aim.position.z = -DISTANCE;

    // Drift marker: a ring with three wings, so shape alone tells the two apart.
    this.drift.add(
      outlined(
        new RingGeometry(0.2, 0.226, 32),
        new RingGeometry(0.2 - OUTLINE, 0.226 + OUTLINE, 32),
        white,
      ),
    );
    bar(this.drift, white, 0.38, 0, 0.3, 0.026);
    bar(this.drift, white, -0.38, 0, 0.3, 0.026);
    bar(this.drift, white, 0, 0.35, 0.026, 0.22);

    // Target: four yellow corners.
    for (const x of [-1, 1]) {
      for (const y of [-1, 1]) {
        bar(this.corners, yellow, x * 0.48, y * 0.62, 0.32, 0.036);
        bar(this.corners, yellow, x * 0.62, y * 0.48, 0.036, 0.32);
      }
    }
    this.label.mesh.position.set(0, -1.0, 0);
    this.bracket.add(this.corners, this.label.mesh);

    // Lead: put the reticle in this circle and fire a torpedo.
    this.lead.add(
      outlined(
        new RingGeometry(0.3, 0.332, 40),
        new RingGeometry(0.3 - OUTLINE, 0.332 + OUTLINE, 40),
        yellow,
      ),
    );
    bar(this.lead, yellow, 0, 0, 0.05, 0.05);

    const head = new Mesh(new CircleGeometry(0.46, 3), yellow);
    this.arrow.add(head);
    bar(this.arrow, yellow, -0.42, 0, 0.42, 0.2);

    this.banner.mesh.position.set(0, BANNER_INSIDE, -DISTANCE);
    this.banner.mesh.visible = false;
    this.add(reticle, this.aim, this.drift, this.bracket, this.lead, this.arrow, this.banner.mesh);
  }

  /** Colour of the sight in this world; green unless the planet is green itself. */
  setColor(color = GREEN): void {
    this.calm = color;
    this.rim.color.set(color);
  }

  /** The reticle jumps open with every shot. */
  fired(strength: number): void {
    this.kick = Math.max(this.kick, strength);
  }

  /** Tells the pilot that a shot landed. */
  confirmHit(strong: boolean): void {
    this.hitLevel = strong ? 1.6 : 1;
  }

  /** Large message with a smaller second line. Empty text hides it. */
  message(title: string, subtitle = ""): void {
    const text = `${title}\n${subtitle}`;
    if (text === this.bannerText) return;
    this.bannerText = text;
    this.banner.mesh.visible = title !== "";
    const { ctx, texture } = this.banner;
    ctx.clearRect(0, 0, 1024, 300);
    ctx.textAlign = "center";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#000";
    ctx.font = `900 128px ${FONT}`;
    ctx.lineWidth = 22;
    ctx.strokeText(title, 512, 140, 1000);
    ctx.fillStyle = "#ffd500";
    ctx.fillText(title, 512, 140, 1000);
    ctx.font = `900 62px ${FONT}`;
    ctx.lineWidth = 14;
    ctx.strokeText(subtitle, 512, 240, 1000);
    ctx.fillStyle = "#ffffff";
    ctx.fillText(subtitle, 512, 240, 1000);
    texture.needsUpdate = true;
  }

  /** Outside the cockpit only the big messages remain. */
  hideMarkers(): void {
    // Higher up, so the ship stays in clear view.
    this.banner.mesh.position.y = BANNER_OUTSIDE;
    for (const child of this.children) {
      if (child !== this.banner.mesh) child.visible = false;
    }
  }

  update(
    dt: number,
    cursor: { x: number; y: number } | null,
    localVelocity: Vector3,
    target: TargetInfo | null,
  ): void {
    this.reticle.visible = true;
    this.banner.mesh.position.y = BANNER_INSIDE;
    this.kick *= Math.exp(-dt * 16);
    this.reticle.scale.setScalar(1 + this.kick);
    this.hitLevel *= Math.exp(-dt * 9);
    this.hitMark.visible = this.hitLevel > 0.05;
    this.hitMark.scale.setScalar(0.8 + 0.5 * this.hitLevel);
    this.hitMaterial.opacity = Math.min(1, this.hitLevel);

    this.aim.visible = cursor !== null;
    const ready = this.showReady(dt, target);
    if (cursor) this.showStick(cursor.x, cursor.y, ready);

    // Shows where the ship is really going, as opposed to where the nose points.
    const speed = localVelocity.length();
    this.drift.visible = speed > 4 && localVelocity.z < -0.2 * speed;
    if (this.drift.visible) {
      this.drift.position.copy(localVelocity).multiplyScalar(DISTANCE / -localVelocity.z);
    }

    this.bracket.visible = this.lead.visible = this.arrow.visible = false;
    if (!target) return;
    const { x, y, z } = target.position;
    const angle = Math.atan2(Math.hypot(x, y), -z);
    if (angle < VIEW_ANGLE) {
      this.place(this.bracket, target.position);
      const text = `${Math.round(target.distance / 5) * 5}`;
      if (text !== this.labelText) {
        this.labelText = text;
        const { ctx, texture } = this.label;
        ctx.clearRect(0, 0, 256, 80);
        ctx.font = "600 48px Consolas, 'DejaVu Sans Mono', monospace";
        ctx.textAlign = "center";
        ctx.strokeStyle = "rgb(0 6 12 / 0.7)";
        ctx.lineWidth = 5;
        ctx.strokeText(text, 128, 62);
        ctx.fillStyle = "#ffd500";
        ctx.fillText(text, 128, 62);
        texture.needsUpdate = true;
      }
    } else {
      // Outside the windscreen: an arrow shows the shortest way to turn.
      const direction = Math.atan2(y, x);
      this.arrow.visible = true;
      this.arrow.position.set(
        Math.cos(direction) * ARROW_RADIUS,
        Math.sin(direction) * ARROW_RADIUS * 0.72,
        -DISTANCE,
      );
      this.arrow.rotation.z = direction;
    }
    const lead = target.lead;
    if (Math.atan2(Math.hypot(lead.x, lead.y), -lead.z) < VIEW_ANGLE && !ready) this.place(this.lead, lead);
  }

  private showStick(x: number, y: number, ready: boolean): void {
    const push = Math.hypot(x, y);
    const reach = push * STICK_RANGE;
    // Near the centre it would only cover the gun symbol, or the enemy in it.
    this.cursor.visible = reach > (ready ? 0.95 : 0.3);
    this.cursor.position.set(x * STICK_RANGE, y * STICK_RANGE, 0);
    // The limit appears only when the pilot gets near it.
    this.stickRim.fade(0.8 * Math.min(1, Math.max(0, (push - 0.35) / 0.5)));
    const length = reach - CURSOR_RADIUS - LINE_START;
    this.stickLine.visible = this.cursor.visible && length > 0.05;
    if (!this.stickLine.visible) return;
    const angle = Math.atan2(y, x);
    this.stickLine.rotation.z = angle;
    this.stickLine.position.set(Math.cos(angle) * LINE_START, Math.sin(angle) * LINE_START, 0);
    this.stickLine.scale.x = length;
  }

  /** Amber and four closing arcs: a shot fired now would hit. */
  private showReady(dt: number, target: TargetInfo | null): boolean {
    const inGuns = ({ x, y, z }: Vector3) => z < 0 && Math.hypot(x, y) < HIT_RADIUS;
    this.centered = target !== null && target.inSight && inGuns(target.position);
    const ready =
      target !== null &&
      target.inSight &&
      ((this.centered && target.distance < PHASER_RANGE) || inGuns(target.lead));
    this.closed += ((ready ? 1 : 0) - this.closed) * (1 - Math.exp(-dt * 18));
    this.sight.color.set(ready ? AMBER : this.calm);
    this.clamp.group.scale.setScalar(1.7 - 0.7 * this.closed);
    this.clamp.fade(this.closed);
    // The arcs take the place of the corners and the lead circle.
    this.corners.visible = !(ready && this.centered);
    return ready;
  }

  private place(marker: Group, direction: Vector3): void {
    marker.visible = true;
    marker.position.copy(direction).setLength(DISTANCE);
    marker.lookAt(this.localToWorld(CENTER.set(0, 0, 0)));
  }
}

function textPlane(width: number, height: number, size: number) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  const mesh = new Mesh(
    new PlaneGeometry(size, (size * height) / width),
    new MeshBasicMaterial({
      map: texture,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  mesh.renderOrder = 30;
  return { ctx: canvas.getContext("2d")!, texture, mesh };
}
