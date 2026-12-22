import {
  type BufferGeometry,
  CanvasTexture,
  CircleGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  RingGeometry,
  SRGBColorSpace,
  Vector3,
} from "three";

const DISTANCE = 12;
/** Beyond this angle the target counts as outside the windscreen. */
const VIEW_ANGLE = 0.52;
const ARROW_RADIUS = 3.7;
const BANNER_INSIDE = 2.5;
const BANNER_OUTSIDE = 4.1;
const FONT = "'Arial Black', Impact, system-ui, sans-serif";
const CENTER = new Vector3();

export interface TargetInfo {
  /** Direction to the target in the ship frame. */
  position: Vector3;
  /** Where to aim a torpedo, in the ship frame. */
  lead: Vector3;
  distance: number;
}

const flat = (color: number) =>
  new MeshBasicMaterial({ color, transparent: true, opacity: 0.95, depthWrite: false, side: DoubleSide });

/** Dark edge behind the markers: keeps them readable in front of bright planets. */
const OUTLINE = 0.035;
const dark = new MeshBasicMaterial({
  color: 0x00060c,
  transparent: true,
  opacity: 0.8,
  depthWrite: false,
  side: DoubleSide,
});

function outlined(shape: BufferGeometry, edge: BufferGeometry, material: MeshBasicMaterial): Mesh {
  const mesh = new Mesh(shape, material);
  const behind = new Mesh(edge, dark);
  // Drawn before every marker, so no outline ever covers a neighbour.
  behind.renderOrder = -0.5;
  mesh.add(behind);
  return mesh;
}

/** Everything projected onto the windscreen, in the ship frame. */
export class Hud extends Group {
  private readonly reticle = new Group();
  private readonly hitMark = new Group();
  private readonly hitMaterial = flat(0xffffff);
  private hitLevel = 0;
  private kick = 0;
  private readonly aim = new Group();
  private readonly drift = new Group();
  private readonly bracket = new Group();
  private readonly lead = new Group();
  private readonly arrow = new Group();
  private readonly label = textPlane(256, 80, 1.6);
  private readonly banner = textPlane(1024, 300, 8.6);
  private labelText = "";
  private bannerText = "";

  constructor() {
    super();
    const cyan = flat(0x19f0ff);
    const white = flat(0xffffff);
    const yellow = flat(0xffd500);
    const bar = (parent: Group, material: MeshBasicMaterial, x: number, y: number, w: number, h: number) => {
      const edge = new PlaneGeometry(w + 2 * OUTLINE, h + 2 * OUTLINE);
      const mesh = outlined(new PlaneGeometry(w, h), edge, material);
      mesh.position.set(x, y, 0);
      parent.add(mesh);
    };

    const reticle = this.reticle;
    for (const s of [-1, 1]) {
      bar(reticle, cyan, s * 0.42, 0, 0.34, 0.075);
      bar(reticle, cyan, 0, s * 0.42, 0.075, 0.34);
    }
    bar(reticle, cyan, 0, 0, 0.1, 0.1);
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

    // Virtual stick: a solid diamond.
    this.aim.add(outlined(new CircleGeometry(0.17, 4), new CircleGeometry(0.17 + 1.6 * OUTLINE, 4), white));

    // Drift marker: a ring with three wings, so shape alone tells the two apart.
    this.drift.add(
      outlined(
        new RingGeometry(0.2, 0.26, 20),
        new RingGeometry(0.2 - OUTLINE, 0.26 + OUTLINE, 20),
        white,
      ),
    );
    bar(this.drift, white, 0.42, 0, 0.3, 0.05);
    bar(this.drift, white, -0.42, 0, 0.3, 0.05);
    bar(this.drift, white, 0, 0.4, 0.05, 0.26);

    // Target: four yellow corners.
    for (const x of [-1, 1]) {
      for (const y of [-1, 1]) {
        bar(this.bracket, yellow, x * 0.48, y * 0.62, 0.36, 0.085);
        bar(this.bracket, yellow, x * 0.62, y * 0.48, 0.085, 0.36);
      }
    }
    this.label.mesh.position.set(0, -1.0, 0);
    this.bracket.add(this.label.mesh);

    // Lead: put the reticle in this circle and fire a torpedo.
    this.lead.add(
      outlined(
        new RingGeometry(0.28, 0.36, 24),
        new RingGeometry(0.28 - OUTLINE, 0.36 + OUTLINE, 24),
        yellow,
      ),
    );
    bar(this.lead, yellow, 0, 0, 0.1, 0.1);

    const head = new Mesh(new CircleGeometry(0.46, 3), yellow);
    this.arrow.add(head);
    bar(this.arrow, yellow, -0.42, 0, 0.42, 0.2);

    this.banner.mesh.position.set(0, BANNER_INSIDE, -DISTANCE);
    this.banner.mesh.visible = false;
    this.add(reticle, this.aim, this.drift, this.bracket, this.lead, this.arrow, this.banner.mesh);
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
    if (cursor) this.aim.position.set(cursor.x * 2.6, cursor.y * 2.6, -DISTANCE);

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
        ctx.font = `900 62px ${FONT}`;
        ctx.textAlign = "center";
        ctx.strokeStyle = "#000";
        ctx.lineWidth = 10;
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
    if (Math.atan2(Math.hypot(lead.x, lead.y), -lead.z) < VIEW_ANGLE) this.place(this.lead, lead);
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
