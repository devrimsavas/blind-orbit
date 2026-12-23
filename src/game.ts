import {
  Color,
  DirectionalLight,
  FileLoader,
  Group,
  HemisphereLight,
  LoadingManager,
  MathUtils,
  Matrix4,
  PointLight,
  PerspectiveCamera,
  Quaternion,
  RepeatWrapping,
  Scene,
  SRGBColorSpace,
  TextureLoader,
  type Texture,
  Vector3,
  WebGLRenderer,
} from "three";
import { Sound } from "./audio/sound";
import { DesktopInput } from "./input/desktop";
import type { TouchPad } from "./input/touch";
import { COMFORT, readVrCommand, seatPilot, vibrate, wantsRecenter, wantsSoundToggle } from "./input/vr";
import type { Settings } from "./settings";
import { planetBetween } from "./sim/arena";
import { leadPoint } from "./sim/aim";
import { isUsed, mergeCommands, neutralCommand, type ShipCommand } from "./sim/command";
import { ComputerPilot } from "./sim/computerPilot";
import {
  CLOAK_COST,
  HYPERSPACE_COST,
  MAX_ENERGY,
  MAX_SHIELD,
  PHASER_COST,
  PLANET_RADIUS,
  TORPEDO_COST,
  TORPEDO_DAMAGE,
} from "./sim/constants";
import { Duel, ENEMY, PLAYER, type DuelEvent } from "./sim/duel";
import { createBoundary } from "./view/boundary";
import { Cockpit } from "./view/cockpit";
import type { KeyState, PanelState } from "./view/dashboard";
import { Surroundings } from "./view/cockpitMaterials";
import { Dust } from "./view/dust";
import { Effects } from "./view/effects";
import { Hud, type TargetInfo } from "./view/hud";
import { Instruments } from "./view/instruments";
import { decodeModel } from "./view/modelFile";
import { OutsideView, type OutsideEvent } from "./view/outsideView";
import { Planet } from "./view/planet";
import { HUNTER_LOOK, NEEDLE_LOOK, ShipView, type ShipLook } from "./view/shipView";
import { Sky } from "./view/sky";
import { WorldDeck, WORLDS, type World } from "./view/worlds";

/**
 * Wide lenses stretch round things near the edge of the picture into eggs. So
 * the desktop camera uses a moderate angle and sits further back in the seat.
 */
const FOV = 60;
const MAX_HORIZONTAL_FOV = 98;
const SEAT_BACK = 0.3;
const LENS_SHIFT = 0.062;
/** On a phone the buttons cover the lowest part of the picture. */
const TOUCH_LENS_SHIFT = 0.125;
const GLANCE_ANGLE = 1.25;
const { DEG2RAD, RAD2DEG } = MathUtils;
const INSTRUMENT_INTERVAL = 1 / 20;
const STILL = new Vector3();
const ROUNDS_TO_WIN = 3;
const ROUND_PAUSE = 4.5;
/** Torpedoes closer than this set off the alarm. */
const ALARM_RANGE = 230;

/** Phaser emitters beside each cockpit, in the ship frame. */
const PLAYER_MUZZLES = [new Vector3(-1.1, -0.75, -2.2), new Vector3(1.1, -0.75, -2.2)];
const ENEMY_MUZZLES = [new Vector3(-12.5, -2.4, -2.4), new Vector3(12.5, -2.4, -2.4)];

type Phase = "fight" | "roundOver" | "matchOver";

/** The two pictures of a world, once they have arrived. */
interface Place {
  planet: Texture;
  sky: Texture;
  waiting: number;
}

export interface VrStatus {
  /** Frames the headset asked for since the start of the session. */
  frames: number;
  tracked: boolean;
  visibility: string;
}

export class Game {
  readonly vrStatus: VrStatus = { frames: 0, tracked: false, visibility: "" };
  readonly duel = new Duel();
  readonly sound = new Sound();
  readonly input: DesktopInput;
  /** Set on devices played with the fingers. */
  touch?: TouchPad;
  /** Replaced once by a VR-ready one when a PC headset is used. */
  renderer!: WebGLRenderer;
  flying = false;
  private flownBefore = false;
  /** Rounds won by the player and by the computer. */
  readonly score: [number, number] = [0, 0];

  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(FOV, 1, 0.05, 6000);
  /** Turns with the ship but stays at the origin; the world moves instead, which keeps the cockpit steady. */
  private readonly rig = new Group();
  private readonly world = new Group();
  private readonly instruments = new Instruments();
  private cockpit?: Cockpit;
  private readonly hud = new Hud();
  private readonly effects = new Effects();
  private enemyShip?: ShipView;
  private playerShip?: ShipView;
  private readonly outside = new OutsideView();
  /** Where the pilot's eyes are: normally in the cockpit, sometimes outside. */
  private readonly eye = { position: new Vector3(), inverse: new Quaternion() };
  private pilot: ComputerPilot;
  private phase: Phase = "fight";
  private phaseTime = 0;
  /** A short-lived message on the windscreen. */
  private notice = { title: "", subtitle: "", until: 0 };
  private readonly target: TargetInfo = { position: new Vector3(), lead: new Vector3(), distance: 0, inSight: true };
  private readonly toHead = new Quaternion();
  private readonly cockpitMatrix = new Matrix4();
  private readonly dust = new Dust();
  private readonly planet = new Planet();
  private readonly sky = new Sky();
  private readonly deck = new WorldDeck();
  private readonly places = new Map<World, Place>();
  private place?: World;
  /** Lights up the cockpit with every shot. */
  private readonly muzzleLight = new PointLight(0x35d8ff, 0, 7, 1.2);
  private readonly nextMuzzle: [number, number] = [0, 0];
  private readonly around = new Surroundings();
  private readonly planetLight = new DirectionalLight(0xffffff, 0);

  private readonly localVelocity = new Vector3();
  private readonly toShip = new Quaternion();
  private last = 0;
  private time = 0;
  private glance = 0;
  private shake = 0;
  private nextScrape = 0;
  private sinceInstruments = Infinity;
  private needsSeating = true;
  private vrReady = false;
  private handsInUse = true;

  constructor(
    private readonly container: HTMLElement,
    private readonly settings: Settings,
    onReady: () => void,
    onError: () => void,
    private readonly onToggleSound: () => void,
  ) {
    this.useRenderer(new WebGLRenderer({ antialias: true }));

    this.pilot = new ComputerPilot(settings.difficulty, ENEMY);
    this.input = new DesktopInput(settings);
    this.sound.setVolume(settings.volume, settings.muted);

    // Counts the textures and the cockpit model alike.
    const manager = new LoadingManager(
      () => {
        onReady();
        // The other worlds follow while the player is busy with the first.
        this.loadRemainingWorlds();
      },
      undefined,
      onError,
    );
    const loader = new TextureLoader(manager);
    const load = (url: string) => {
      const texture = loader.load(url);
      texture.colorSpace = SRGBColorSpace;
      texture.anisotropy = 8;
      return texture;
    };
    const base = import.meta.env.BASE_URL;
    this.world.add(this.planet, createBoundary());

    const panels = load(`${base}textures/panels.jpg`);
    panels.wrapS = panels.wrapT = RepeatWrapping;
    new FileLoader(manager).setResponseType("arraybuffer").load(`${base}models/cockpit.bin`, (data) => {
      this.cockpit = new Cockpit(this.instruments, decodeModel(data as ArrayBuffer), panels, this.around);
      this.rig.add(this.cockpit);
    });
    const loadShip = (name: string, look: ShipLook, use: (ship: ShipView) => void) =>
      new FileLoader(manager)
        .setResponseType("arraybuffer")
        .load(`${base}models/${name}.bin`, (data) => {
          const ship = new ShipView(decodeModel(data as ArrayBuffer), panels, look);
          this.world.add(ship);
          use(ship);
        });
    loadShip("enemy", HUNTER_LOOK, (ship) => (this.enemyShip = ship));
    loadShip("player", NEEDLE_LOOK, (ship) => (this.playerShip = ship));
    this.world.add(this.effects);

    // Cool light through the canopy, plus the glow of the screens from below.
    const canopyLight = new DirectionalLight(0xf6faff, 3.3);
    canopyLight.position.set(-0.7, 1.5, 0.75);
    const screenLight = new PointLight(0x2fd8ff, 0.35, 2.2, 1.6);
    screenLight.position.set(0, -0.3, -0.55);
    this.rig.add(this.camera, this.hud, canopyLight, canopyLight.target, screenLight, this.muzzleLight);
    this.muzzleLight.position.set(0, -0.2, -1.9);

    this.scene.background = new Color(0x000000);
    this.scene.add(
      this.sky,
      this.world,
      this.dust,
      this.rig,
      this.planetLight,
      new HemisphereLight(0xdcebff, 0x4a5670, 2.6),
    );

    const first = this.deck.draw(() => true)!;
    this.loadWorld(first, manager);
    this.enter(first);
    this.startMatch();
    addEventListener("resize", () => this.resize());
    this.resize();
    this.run();
  }

  private useRenderer(renderer: WebGLRenderer): void {
    this.renderer = renderer;
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.xr.enabled = true;
    // The pilot sits: the head starts at the origin, wherever the floor is.
    renderer.xr.setReferenceSpaceType("local");
    renderer.xr.addEventListener("sessionstart", () => {
      this.needsSeating = true;
      Object.assign(this.vrStatus, { frames: 0, tracked: false, visibility: "" });
    });
    renderer.xr.addEventListener("sessionend", () => this.resize());
    this.container.append(renderer.domElement);
  }

  private run(): void {
    this.renderer.setAnimationLoop((now, xrFrame) => this.frame(now, xrFrame));
  }

  /**
   * PC headsets (SteamVR, Quest Link) want the steps in a strict order: first
   * the VR session, then a drawing context made for VR. Converting the normal
   * context, or asking for a VR one without a session, can freeze the browser.
   * So call this with the session already running, before handing it over.
   */
  prepareForPcHeadset(): void {
    if (this.vrReady) return;
    this.vrReady = true;
    const old = this.renderer;
    old.setAnimationLoop(null);
    old.domElement.remove();
    old.dispose();
    old.forceContextLoss();

    // Three.js prefers projection layers where they exist; the plain layer is
    // the path that works with every PC runtime.
    if (typeof XRWebGLBinding !== "undefined") {
      Reflect.deleteProperty(XRWebGLBinding.prototype, "createProjectionLayer");
    }
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("webgl2", {
      xrCompatible: true,
      antialias: true,
      alpha: true,
      depth: true,
      stencil: false,
    } as WebGLContextAttributes);
    this.useRenderer(new WebGLRenderer({ canvas, context: context ?? undefined, antialias: true }));
    this.resize();
    this.run();
  }

  private loadWorld(world: World, manager: LoadingManager): void {
    const loader = new TextureLoader(manager);
    const place: Partial<Place> = { waiting: 2 };
    for (const part of ["planet", "sky"] as const) {
      const url = `${import.meta.env.BASE_URL}textures/${world.id}_${part}.jpg`;
      const texture = loader.load(url, () => place.waiting!--);
      texture.colorSpace = SRGBColorSpace;
      texture.anisotropy = 8;
      place[part] = texture;
    }
    this.places.set(world, place as Place);
  }

  private loadRemainingWorlds(): void {
    if (this.places.size === WORLDS.length) return;
    // A world that fails to load is simply never drawn.
    const quiet = new LoadingManager();
    for (const world of WORLDS) if (!this.places.has(world)) this.loadWorld(world, quiet);
  }

  private enter(world: World): void {
    const old = this.place && this.places.get(this.place);
    const { planet, sky } = this.places.get(world)!;
    this.place = world;
    this.planet.show(world, planet);
    this.sky.show(sky);
    this.planetLight.color.set(world.light);
    this.around.planetColor.value.set(world.reflection);
    this.around.sky.value = sky;
    this.instruments.planetColor = world.chart;
    this.hud.setColor(world.sight);
    // Frees graphics memory only; the pictures stay ready for a later visit.
    if (old && old.planet !== planet) {
      old.planet.dispose();
      old.sky.dispose();
    }
  }

  /** Begins a new match with the difficulty chosen in the menu. */
  startMatch(): void {
    this.score.fill(0);
    // Before the very first fight the chosen world is already on screen.
    if (this.flownBefore) this.deck.shuffle();
    this.startRound();
  }

  private startRound(): void {
    if (this.flownBefore) {
      const next = this.deck.draw((w) => this.places.get(w)?.waiting === 0, this.place);
      if (next) this.enter(next);
      // Arrival by hyperspace: also hides the change of scenery.
      this.cockpit?.flash(0xffffff, 1);
      this.sound.hyperspace();
    }
    this.duel.reset();
    this.effects.reset();
    this.outside.reset();
    this.pilot = new ComputerPilot(this.settings.difficulty, ENEMY);
    this.phase = "fight";
    this.phaseTime = 0;
    this.shake = 0;
    this.announce(`ROUND ${this.score[0] + this.score[1] + 1}`, this.place!.name, 2.6);
  }

  /** Applies the sound settings; shows the change if a fight is on. */
  soundChanged(): void {
    const { volume, muted } = this.settings;
    this.sound.setVolume(volume, muted);
    // Never cover the result of a round.
    if (this.flying && this.phase === "fight") {
      this.announce(muted ? "SOUND OFF" : "SOUND ON", "", 1.2);
    }
  }

  private announce(title: string, subtitle: string, seconds: number): void {
    this.notice = { title, subtitle, until: this.time + seconds };
  }

  /** Fits the picture to the window and to the buttons on it. */
  resize(): void {
    // During VR the headset sets the picture size; catch up when it ends.
    if (this.renderer.xr.isPresenting) return;
    this.camera.aspect = innerWidth / innerHeight;
    const widest = Math.tan((MAX_HORIZONTAL_FOV / 2) * DEG2RAD) / this.camera.aspect;
    this.camera.fov = Math.min(FOV, 2 * Math.atan(widest) * RAD2DEG);
    // Shifts the picture, not the view direction: more dashboard, less canopy.
    const shift = innerHeight * (this.touch?.active ? TOUCH_LENS_SHIFT : LENS_SHIFT);
    this.camera.setViewOffset(innerWidth, innerHeight, 0, shift, innerWidth, innerHeight);
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(innerWidth, innerHeight);
  }

  private frame(now: number, xrFrame?: XRFrame): void {
    // Cap long gaps (hidden tab) so the ship never jumps.
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    if (xrFrame) {
      this.seat(xrFrame);
      const base = this.renderer.xr.getReferenceSpace();
      this.vrStatus.frames++;
      this.vrStatus.tracked = base !== null && xrFrame.getViewerPose(base) !== undefined;
      this.vrStatus.visibility = xrFrame.session.visibilityState;
    }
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
        ? this.readBothInVr(session)
        : this.readDesk();

    if (session && !paused && wantsSoundToggle(session)) this.onToggleSound();

    this.time += dt;
    const ship = this.duel.fighters[PLAYER];
    if (!paused) {
      this.flownBefore = true;
      const events = this.duel.update(dt, [command, this.pilot.think(this.duel, dt)]);
      this.placeWorld();
      for (const event of events) this.handle(event);
      this.advanceMatch(dt, command);
      this.outside.update(dt, ship, session !== null, (event) => this.handleOutside(event));
    }
    this.placeWorld();
    this.updateSound(command, paused);

    const outside = this.outside.active;
    const eye = this.eye.position;
    this.dust.update(eye, outside && this.outside.mode === "death" ? STILL : ship.velocity);
    this.planet.update(this.time);
    this.effects.update(paused ? 0 : dt, this.time, this.duel.torpedoes);
    this.enemyShip?.update(dt, this.time, this.duel.fighters[ENEMY], eye);
    this.updatePlayerShip(dt);

    const distance = eye.length();
    this.planetLight.position.copy(eye).negate().normalize();
    this.planetLight.intensity = 3.2 * (PLANET_RADIUS / distance) ** 1.3;
    this.around.planetDirection.value.copy(this.planetLight.position);
    this.around.planetSize.value = Math.sqrt(Math.max(0, 1 - (PLANET_RADIUS / distance) ** 2));
    this.around.toCockpit.value.setFromMatrix4(this.cockpitMatrix.makeRotationFromQuaternion(this.eye.inverse));

    if (this.cockpit) this.cockpit.visible = !outside;
    const keys = this.keyStates(command);
    if (this.touch?.active) this.touch.showState(keys);
    this.cockpit?.update(dt, command, keys, session !== null && this.handsInUse, this.time);
    this.muzzleLight.intensity *= Math.exp(-dt * 18);
    if (outside) {
      this.hud.hideMarkers();
    } else {
      this.localVelocity.copy(ship.velocity).applyQuaternion(this.toShip);
      const mouseSteers = !session || document.pointerLockElement !== null;
      this.hud.update(dt, mouseSteers ? this.input.stick : null, this.localVelocity, this.findTarget());
    }
    const showNotice = this.flying && this.time < this.notice.until;
    this.hud.message(showNotice ? this.notice.title : "", showNotice ? this.notice.subtitle : "");

    this.sinceInstruments += dt;
    if (this.sinceInstruments >= INSTRUMENT_INTERVAL) {
      this.sinceInstruments = 0;
      this.instruments.update(this.duel, this.time % 0.5 < 0.25);
    }

    // In VR the headset owns the camera: no glancing and no shaking there.
    this.hud.position.z = session ? 0 : SEAT_BACK;
    if (!session) {
      const target = paused || outside ? 0 : -this.input.glance * GLANCE_ANGLE;
      this.glance += (target - this.glance) * (1 - Math.exp(-dt * 11));
      this.shake *= Math.exp(-dt * 6);
      const jitter = () => (Math.random() - 0.5) * this.shake * 0.05;
      this.camera.position.set(jitter(), jitter(), SEAT_BACK);
      this.camera.rotation.set(jitter(), this.glance, 0, "YXZ");
    }
  }

  /** Keyboard and mouse, plus the fingers on a phone. */
  private readDesk(): ShipCommand {
    const desk = this.input.read();
    if (!this.touch?.active) return desk;
    const { velocity } = this.duel.fighters[PLAYER];
    const forward = -this.localVelocity.copy(velocity).applyQuaternion(this.toShip).z;
    return mergeCommands(desk, this.touch.read(forward, velocity.length()));
  }

  /** In VR the controllers and the PC's keyboard and mouse all work. */
  private readBothInVr(session: XRSession): ShipCommand {
    const hands = readVrCommand(session, this.settings);
    const desk = this.input.readInVr(COMFORT);
    // The cockpit keys show the labels of whatever was used last.
    if (isUsed(hands)) this.handsInUse = true;
    else if (isUsed(desk)) this.handsInUse = false;
    return mergeCommands(hands, desk);
  }

  /** Moves the world around the eye, which stays at the origin. */
  private placeWorld(): void {
    const ship = this.duel.fighters[PLAYER];
    this.toShip.copy(ship.orientation).invert();
    const { position, orientation } = this.outside.active ? this.outside : ship;
    this.eye.position.copy(position);
    this.eye.inverse.copy(orientation).invert();
    this.world.position.copy(position).negate();
    this.rig.quaternion.copy(orientation);
  }

  /** A world position as the pilot's ears hear it: relative to the turned head. */
  private heard(position: Vector3): Vector3 {
    this.toHead.copy(this.camera.quaternion).invert().multiply(this.eye.inverse);
    return position.clone().sub(this.eye.position).applyQuaternion(this.toHead);
  }

  /** The pilot's own ship is only drawn when seen from outside. */
  private updatePlayerShip(dt: number): void {
    const view = this.playerShip;
    if (!view) return;
    const { active, ship } = this.outside;
    if (!active || !ship.visible) {
      view.visible = false;
      return;
    }
    const player = this.duel.fighters[PLAYER];
    view.update(dt, this.time, { ...player, ...ship, alive: true, cloaked: false }, this.eye.position);
  }

  private handleOutside(event: OutsideEvent): void {
    const { position } = this.outside.ship;
    if (event === "burning") {
      const at = new Vector3().randomDirection().multiplyScalar(6 * Math.random()).add(position);
      this.effects.explosion(at, 0.45, Math.random() < 0.5 ? 0xff5a00 : 0xffc400);
      this.sound.explosion(0.15, this.heard(at));
    } else {
      this.effects.explosion(position, 2.2, 0xff6a00);
      this.effects.explosion(position, 1.3, 0x19c8ff);
      this.sound.explosion(3, this.heard(position));
    }
  }

  private updateSound(command: ShipCommand, paused: boolean): void {
    if (paused) return;
    const [player, enemy] = this.duel.fighters;
    this.sound.engine(player.alive ? command.throttle : 0);
    this.sound.enemyEngine(this.heard(enemy.position), enemy.throttle, enemy.alive && !enemy.cloaked);
    if (!player.alive) return;

    let nearest = Infinity;
    for (const t of this.duel.torpedoes) {
      if (t.side === PLAYER && t.age < 1.5) continue;
      nearest = Math.min(nearest, t.position.distanceTo(player.position));
    }
    if (nearest < ALARM_RANGE) this.sound.torpedoAlarm(nearest);
  }

  private keyStates(command: ShipCommand): PanelState {
    const ship = this.duel.fighters[PLAYER];
    const state = (active: boolean, usable: boolean): KeyState =>
      !ship.alive ? "off" : active ? "active" : usable ? "ready" : "off";
    const flowing = command.toShield !== command.toEnergy;
    const weapons = [
      state(command.phaser && ship.energy >= PHASER_COST, ship.energy >= PHASER_COST),
      state(command.torpedo && ship.energy >= TORPEDO_COST, ship.energy >= TORPEDO_COST),
      state(ship.locking, ship.energy >= 1 && !ship.cloaked),
      state(ship.cloaked, ship.energy >= 2 * CLOAK_COST),
      state(false, ship.energy >= HYPERSPACE_COST && ship.hyperspaceReload === 0),
    ];
    const canFill = ship.energy > 0.5 && ship.shield < MAX_SHIELD;
    const canDrain = ship.shield > 0.5 && ship.energy < MAX_ENERGY;
    return {
      weapons,
      toShield: state(flowing && command.toShield && canFill, canFill),
      toEnergy: state(flowing && command.toEnergy && canDrain, canDrain),
    };
  }

  private findTarget(): TargetInfo | null {
    if (!this.duel.hasLock(PLAYER)) return null;
    const [player, enemy] = this.duel.fighters;
    const { position, lead } = this.target;
    leadPoint(player.position, player.velocity, enemy.position, enemy.velocity, lead);
    lead.sub(player.position).applyQuaternion(this.toShip);
    position.copy(enemy.position).sub(player.position);
    this.target.distance = position.length();
    this.target.inSight = !planetBetween(player.position, enemy.position);
    position.applyQuaternion(this.toShip);
    return this.target;
  }

  /** Turns what happened in the rules into light, sound and shaking. */
  private handle(event: DuelEvent): void {
    const [player, enemy] = this.duel.fighters;
    switch (event.type) {
      case "torpedo":
        this.sound.torpedo(event.side === PLAYER ? undefined : this.heard(event.position));
        if (event.side === PLAYER) this.recoil(1);
        break;
      case "phaser": {
        const [ship, muzzles] =
          event.side === PLAYER ? [player, PLAYER_MUZZLES] : [enemy, ENEMY_MUZZLES];
        // Left and right fire in turn.
        this.nextMuzzle[event.side] = 1 - this.nextMuzzle[event.side];
        const from = muzzles[this.nextMuzzle[event.side]]
          .clone()
          .applyQuaternion(ship.orientation)
          .add(ship.position);
        // A beam that hits the pilot's own ship ends just outside the windscreen.
        const end = event.end.clone();
        if (event.side === ENEMY && event.hit === "ship") {
          end.add(new Vector3(0, -1.6, -1).applyQuaternion(ship.orientation));
        }
        this.effects.phaser(from, end, event.side);
        this.sound.phaser(event.side === PLAYER ? undefined : this.heard(ship.position));
        if (event.side === PLAYER) this.recoil(0.3);
        if (event.hit === "ship") this.effects.explosion(event.end, 0.4);
        break;
      }
      case "hit":
        if (event.side === PLAYER) {
          const strength = Math.min(1, event.damage / 5);
          this.cockpit?.flash(0xff4a00, 0.15 + strength * 0.55);
          this.shake = Math.max(this.shake, 0.3 + strength);
          this.sound.impact(strength);
          if (event.ownTorpedo) this.announce("OUCH!", "THAT WAS YOUR OWN TORPEDO", 2.2);
        } else {
          const heavy = event.damage >= TORPEDO_DAMAGE;
          this.enemyShip?.struck(heavy);
          this.hud.confirmHit(heavy);
          this.sound.hitConfirmed(heavy);
          if (heavy) {
            this.effects.explosion(event.position, 1.5, 0xffb000);
            this.sound.explosion(1, this.heard(event.position));
          }
        }
        break;
      case "burst":
        this.effects.explosion(event.position, 0.7);
        this.sound.explosion(0.3, this.heard(event.position));
        break;
      case "crash":
        if (event.side === PLAYER) {
          const strength = Math.min(1, 0.4 + event.speed / 150);
          this.cockpit?.flash(0xff5a00, 0.3 + strength * 0.5);
          this.shake = Math.max(this.shake, 0.4 + strength);
          this.sound.impact(strength);
          this.announce("CRASH!", `SHIELD -${Math.round(event.damage)}`, 1.6);
          // Leave the pilot time to read it.
          this.nextScrape = this.time + 1;
        } else {
          this.effects.explosion(event.position, 1.2, 0xffb000);
          this.sound.explosion(0.8, this.heard(event.position));
        }
        break;
      case "scrape":
        if (event.side === PLAYER) {
          this.shake = Math.max(this.shake, 0.45);
          if (this.time > this.nextScrape) {
            this.nextScrape = this.time + 0.25;
            this.cockpit?.flash(0xff5a00, 0.3);
            this.sound.impact(0.3);
            this.announce("PULL UP!", "THE GROUND EATS YOUR SHIELD", 0.6);
          }
        }
        break;
      case "crossing":
        if (event.side === PLAYER) {
          this.cockpit?.flash(0x19d8ff, 0.75);
          this.sound.crossing();
        }
        break;
      case "lock":
        if (event.side === PLAYER) this.sound.lock(event.on);
        break;
      case "cloak":
        if (event.side === PLAYER) this.sound.cloak(event.on);
        break;
      case "hyperspace":
        this.effects.explosion(event.from, 1, 0x5a7bff);
        if (event.side === PLAYER) {
          this.cockpit?.flash(0xffffff, 1);
          this.sound.hyperspace();
        }
        break;
      case "refused":
        if (event.side === PLAYER) this.sound.refused();
        break;
      case "destroyed":
        if (event.side === PLAYER) {
          this.cockpit?.flash(0xff3000, 0.9);
          this.shake = 3;
          this.sound.impact(1);
          this.outside.start("death", player);
        } else {
          this.effects.explosion(event.position, 4);
          this.sound.explosion(2.5, this.heard(event.position));
        }
        break;
    }
  }

  /** The kick of the pilot's own weapons: light, shaking and, in VR, the hands. */
  private recoil(strength: number): void {
    this.muzzleLight.intensity = Math.max(this.muzzleLight.intensity, 7 * strength);
    this.hud.fired(0.3 + strength * 0.7);
    this.shake = Math.max(this.shake, strength * 0.55);
    const session = this.renderer.xr.getSession();
    if (session) vibrate(session, strength > 0.5 ? "left" : "right", strength);
  }

  private advanceMatch(dt: number, command: ShipCommand): void {
    this.phaseTime += dt;
    if (this.phase === "fight") {
      const [player, enemy] = this.duel.fighters;
      if (player.alive && enemy.alive) return;
      const won = player.alive;
      this.score[won ? PLAYER : ENEMY]++;
      const matchOver = Math.max(...this.score) >= ROUNDS_TO_WIN;
      this.phase = matchOver ? "matchOver" : "roundOver";
      this.phaseTime = 0;
      const tally = `YOU ${this.score[0]} : ${this.score[1]} HUNTER`;
      if (matchOver) {
        this.announce(won ? "YOU WIN!" : "HUNTER WINS", `${tally}   FIRE TO PLAY AGAIN`, Infinity);
        if (won) this.outside.start("victory", player);
      } else {
        this.announce(won ? "HUNTER DESTROYED" : "SHIP DESTROYED", tally, ROUND_PAUSE);
      }
      this.sound.result(won);
    } else if (this.phase === "roundOver") {
      if (this.phaseTime > ROUND_PAUSE) this.startRound();
    } else if (this.phaseTime > 2.5 && (command.phaser || command.torpedo)) {
      this.startMatch();
    }
  }
}
