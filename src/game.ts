import {
  Color,
  DirectionalLight,
  FileLoader,
  Group,
  HemisphereLight,
  LoadingManager,
  PointLight,
  PerspectiveCamera,
  Quaternion,
  RepeatWrapping,
  Scene,
  SRGBColorSpace,
  TextureLoader,
  Vector3,
  WebGLRenderer,
} from "three";
import { Sound } from "./audio/sound";
import { DesktopInput } from "./input/desktop";
import { readVrCommand, seatPilot, wantsRecenter } from "./input/vr";
import type { Settings } from "./settings";
import { neutralCommand } from "./sim/command";
import { PLANET_RADIUS } from "./sim/constants";
import { createShip, updateShip } from "./sim/ship";
import { createBoundary } from "./view/boundary";
import { Cockpit } from "./view/cockpit";
import { Dust } from "./view/dust";
import { Instruments } from "./view/instruments";
import { decodeModel } from "./view/modelFile";
import { Planet } from "./view/planet";
import { createSky } from "./view/sky";

const FOV = 78;
const GLANCE_ANGLE = 1.25;
const INSTRUMENT_INTERVAL = 1 / 20;

export class Game {
  readonly ship = createShip();
  readonly sound = new Sound();
  readonly input: DesktopInput;
  readonly renderer: WebGLRenderer;
  flying = false;

  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(FOV, 1, 0.05, 6000);
  /** Turns with the ship but stays at the origin; the world moves instead, which keeps the cockpit steady. */
  private readonly rig = new Group();
  private readonly world = new Group();
  private readonly instruments = new Instruments();
  private cockpit?: Cockpit;
  private readonly dust = new Dust();
  private readonly planet: Planet;
  private readonly lavaLight = new DirectionalLight(0xff6a1a, 0);

  private readonly localVelocity = new Vector3();
  private readonly toShip = new Quaternion();
  private last = 0;
  private time = 0;
  private glance = 0;
  private shake = 0;
  private sinceInstruments = Infinity;
  private needsSeating = true;

  constructor(
    container: HTMLElement,
    private readonly settings: Settings,
    onReady: () => void,
    onError: () => void,
  ) {
    this.renderer = new WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.xr.enabled = true;
    // The pilot sits: the head starts at the origin, wherever the floor is.
    this.renderer.xr.setReferenceSpaceType("local");
    this.renderer.xr.addEventListener("sessionstart", () => (this.needsSeating = true));
    container.append(this.renderer.domElement);

    this.input = new DesktopInput(settings);
    this.sound.muted = settings.muted;

    // Counts the textures and the cockpit model alike.
    const manager = new LoadingManager(onReady, undefined, onError);
    const loader = new TextureLoader(manager);
    const load = (url: string) => {
      const texture = loader.load(url);
      texture.colorSpace = SRGBColorSpace;
      texture.anisotropy = 8;
      return texture;
    };
    const base = import.meta.env.BASE_URL;
    this.planet = new Planet(load(`${base}textures/planet.jpg`));
    this.world.add(this.planet, createBoundary());

    const panels = load(`${base}textures/panels.jpg`);
    panels.wrapS = panels.wrapT = RepeatWrapping;
    new FileLoader(manager).setResponseType("arraybuffer").load(`${base}models/cockpit.bin`, (data) => {
      this.cockpit = new Cockpit(this.instruments, decodeModel(data as ArrayBuffer), panels);
      this.rig.add(this.cockpit);
    });

    // Cool light through the canopy, plus the glow of the screens from below.
    const canopyLight = new DirectionalLight(0xf6faff, 3.3);
    canopyLight.position.set(-0.7, 1.5, 0.75);
    const screenLight = new PointLight(0x2fd8ff, 0.35, 2.2, 1.6);
    screenLight.position.set(0, -0.3, -0.55);
    this.rig.add(this.camera, canopyLight, canopyLight.target, screenLight);

    this.scene.background = new Color(0x000000);
    this.scene.add(
      createSky(load(`${base}textures/sky.jpg`)),
      this.world,
      this.dust,
      this.rig,
      this.lavaLight,
      new HemisphereLight(0xdcebff, 0x4a5670, 2.6),
    );

    this.resetShip();
    addEventListener("resize", () => this.resize());
    this.resize();
    this.renderer.setAnimationLoop((now, xrFrame) => this.frame(now, xrFrame));
  }

  resetShip(): void {
    this.ship.position.set(60, -30, 640);
    this.ship.velocity.set(18, 0, -10);
    this.ship.spin.set(0, 0, 0);
    this.ship.orientation.identity();
  }

  private resize(): void {
    this.camera.aspect = innerWidth / innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(innerWidth, innerHeight);
  }

  private frame(now: number, xrFrame?: XRFrame): void {
    // Cap long gaps (hidden tab) so the ship never jumps.
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    if (xrFrame) this.seat(xrFrame);
    this.update(Math.max(0, dt));
    this.renderer.render(this.scene, this.camera);
  }

  /** Puts the pilot's head at the cockpit's eye point, at the start and on request. */
  private seat(frame: XRFrame): void {
    if (wantsRecenter(frame.session)) this.needsSeating = true;
    const base = this.renderer.xr.getReferenceSpace();
    if (!this.needsSeating || !base) return;
    const seated = seatPilot(frame, base);
    if (!seated) return;
    this.renderer.xr.setReferenceSpace(seated);
    this.needsSeating = false;
  }

  update(dt: number): void {
    const session = this.renderer.xr.getSession();
    const paused = !this.flying || session?.visibilityState === "hidden";
    const command = paused
      ? neutralCommand()
      : session
        ? readVrCommand(session, this.settings)
        : this.input.read();

    const { ship } = this;
    if (!paused) {
      const events = updateShip(ship, command, dt);
      if (events.crossings > 0) {
        this.cockpit?.flash(0x19d8ff, 0.75);
        this.sound.crossing();
      }
      if (events.impact > 3) {
        const strength = Math.min(1, events.impact / 120);
        this.cockpit?.flash(0xff5a00, 0.25 + strength * 0.5);
        this.shake = Math.max(this.shake, strength);
        this.sound.impact(strength);
      }
      this.sound.engine(command.throttle);
    }

    this.time += dt;
    this.world.position.copy(ship.position).negate();
    this.rig.quaternion.copy(ship.orientation);
    this.dust.update(ship.position, ship.velocity);
    this.planet.update(this.time);

    const distance = ship.position.length();
    this.lavaLight.position.copy(ship.position).negate().normalize();
    this.lavaLight.intensity = 3.2 * (PLANET_RADIUS / distance) ** 1.3;

    this.toShip.copy(ship.orientation).invert();
    this.localVelocity.copy(ship.velocity).applyQuaternion(this.toShip);
    this.cockpit?.update(dt, command, session ? null : this.input.stick, this.localVelocity);

    this.sinceInstruments += dt;
    if (this.sinceInstruments >= INSTRUMENT_INTERVAL) {
      this.sinceInstruments = 0;
      this.instruments.update(ship);
    }

    // In VR the headset owns the camera: no glancing and no shaking there.
    if (!session) {
      const target = paused ? 0 : -this.input.glance * GLANCE_ANGLE;
      this.glance += (target - this.glance) * (1 - Math.exp(-dt * 11));
      this.shake *= Math.exp(-dt * 6);
      const jitter = () => (Math.random() - 0.5) * this.shake * 0.05;
      this.camera.position.set(jitter(), jitter(), 0);
      this.camera.rotation.set(jitter(), this.glance, 0, "YXZ");
    }
  }
}
