import "@fontsource/michroma/latin-400.css";
import "@fontsource/orbitron/latin-900.css";
import "./style.css";
import { Music } from "./audio/music";
import { Game } from "./game";
import { TouchPad } from "./input/touch";
import type { Difficulty } from "./sim/computerPilot";
import { loadSettings, saveSettings } from "./settings";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const settings = loadSettings();
const menu = $("menu");
const flyButton = $<HTMLButtonElement>("fly");
const vrButton = $<HTMLButtonElement>("vr");
const message = $("message");

const game = new Game(
  $("view"),
  settings,
  () => {
    flyButton.disabled = false;
    flyButton.textContent = "FIGHT";
  },
  () => {
    message.textContent = "Some files did not load. Please refresh the page.";
  },
  toggleSound,
);

const music = new Music(`${import.meta.env.BASE_URL}music/theme.mp3`);
function musicChanged(): void {
  music.setVolume(settings.muted ? 0 : settings.volume * settings.music);
}
musicChanged();
document.addEventListener("visibilitychange", () => {
  // In a headset the page itself may count as hidden.
  music.setSuspended(document.hidden && !game.renderer.xr.isPresenting);
  if (document.hidden && touchPad.active) setFlying(false);
});

/** Title picture first, as on the old arcade machines; any key opens the menu. */
const splash = $("splash");
function closeSplash(e: Event): void {
  if (e instanceof KeyboardEvent && e.repeat) return;
  // This key press belongs to the title picture alone.
  e.preventDefault();
  e.stopImmediatePropagation();
  removeEventListener("keydown", closeSplash, true);
  removeEventListener("pointerdown", closeSplash, true);
  menu.hidden = false;
  splash.classList.add("leaving");
  setTimeout(() => splash.remove(), 450);
}
addEventListener("keydown", closeSplash, true);
addEventListener("pointerdown", closeSplash, true);

/** True while the current fight is played with the fingers. */
let withFingers = false;
const touchPad = new TouchPad($("touch"), game.input.stick, () => setFlying(false));
game.touch = touchPad;

function setFlying(flying: boolean): void {
  game.flying = flying;
  game.input.reset();
  game.input.active = flying;
  menu.hidden = flying;
  touchPad.show(flying && withFingers);
  game.resize();
  music.setFighting(flying);
  if (flying) {
    game.sound.start();
    flyButton.textContent = "RESUME";
    $("restart").hidden = false;
  } else {
    game.sound.pause();
  }
}

async function lockMouse(): Promise<void> {
  message.textContent = "";
  try {
    // Raw input skips the operating system's mouse acceleration.
    await game.renderer.domElement.requestPointerLock({ unadjustedMovement: true });
  } catch {
    try {
      await game.renderer.domElement.requestPointerLock();
    } catch {
      message.textContent = "The browser needs a moment. Click again.";
    }
  }
}

const byFinger = matchMedia("(pointer: coarse)");
const upright = matchMedia("(orientation: portrait)");
const rotate = $("rotate");

/** Mouse or fingers, whichever pressed the button. */
function fly(e: Event): void {
  const { pointerType } = e as PointerEvent;
  withFingers = pointerType === "touch" || (pointerType !== "mouse" && byFinger.matches);
  if (withFingers) void flyWithFingers();
  else void lockMouse();
}

async function flyWithFingers(): Promise<void> {
  message.textContent = "";
  // Sound may only start right in the tap, not after the waiting below.
  game.sound.start();
  try {
    if (!document.fullscreenElement) {
      await document.documentElement.requestFullscreen({ navigationUI: "hide" });
    }
    await (screen.orientation as unknown as { lock(to: string): Promise<void> }).lock("landscape");
  } catch {
    // Not every phone allows it; then the player turns the phone by hand.
  }
  // Gives the picture time to turn before asking for it.
  await new Promise((done) => setTimeout(done, 250));
  if (upright.matches) {
    menu.hidden = true;
    rotate.hidden = false;
  } else {
    setFlying(true);
  }
}
upright.addEventListener("change", () => {
  if (upright.matches) {
    if (touchPad.active) setFlying(false);
  } else if (!rotate.hidden) {
    rotate.hidden = true;
    setFlying(true);
  }
});
$("rotate-back").addEventListener("click", () => {
  rotate.hidden = true;
  setFlying(false);
});
document.addEventListener("fullscreenchange", () => {
  // The back gesture of a phone ends the full screen: take it as a pause.
  if (!document.fullscreenElement && touchPad.active) setFlying(false);
});

flyButton.addEventListener("click", fly);
$("restart").addEventListener("click", (e) => {
  game.startMatch();
  fly(e);
});
document.addEventListener("pointerlockchange", () => {
  // Leaving the mouse must not leave the ship turning.
  if (!document.pointerLockElement) game.input.stick.center();
  if (!game.renderer.xr.isPresenting) setFlying(document.pointerLockElement !== null);
});

if (navigator.xr) {
  void navigator.xr.isSessionSupported("immersive-vr").then((supported) => {
    vrButton.hidden = !supported;
    $("vr-controls").hidden = !supported;
  }).catch(() => {
    // Embedded in a page that does not allow VR: play on the screen.
  });
}
let vrTimer = 0;

/** While the picture is in the headset, the PC shows how VR is doing. */
function watchVr(): void {
  const panel = $("vr-status");
  const lines = $("vr-lines");
  panel.hidden = false;
  let before = 0;
  const show = () => {
    const { frames, tracked, visibility } = game.vrStatus;
    lines.textContent = [
      `Frames per second: ${frames - before}`,
      `Headset tracking: ${tracked ? "yes" : "no"}`,
      `Headset picture: ${visibility || "waiting"}`,
      ...problems,
    ].join("\n");
    before = frames;
  };
  show();
  vrTimer = window.setInterval(show, 1000);
}

const problems: string[] = [];
const describe = (error: unknown) => (error instanceof Error ? `${error.name}: ${error.message}` : String(error));
addEventListener("error", (e) => problems.length < 5 && problems.push(`Problem: ${e.message}`));

/** Browsers inside a headset draw right there and need no special context. */
const STANDALONE_HEADSET = /OculusBrowser|Quest|Pico/i.test(navigator.userAgent);

vrButton.addEventListener("click", async () => {
  message.textContent = "STARTING VR...";
  let session: XRSession | undefined;
  try {
    session = await navigator.xr!.requestSession("immersive-vr");
    session.addEventListener("end", () => {
      clearInterval(vrTimer);
      $("vr-status").hidden = true;
      if (document.pointerLockElement) document.exitPointerLock();
      setFlying(false);
    });
    problems.length = 0;
    if (!STANDALONE_HEADSET) game.prepareForPcHeadset();
    game.renderer.domElement.addEventListener("webglcontextlost", () => {
      problems.push("Problem: the graphics context was lost");
    });
    await game.renderer.xr.setSession(session);
    message.textContent = "";
    withFingers = false;
    setFlying(true);
    watchVr();
  } catch (error) {
    await session?.end().catch(() => undefined);
    message.textContent = `Could not start VR. ${describe(error)}`;
  }
});
$("vr-mouse").addEventListener("click", () => void lockMouse());
$("vr-exit").addEventListener("click", () => void game.renderer.xr.getSession()?.end());

const sensitivity = $<HTMLInputElement>("sensitivity");
const invert = $<HTMLInputElement>("invert");
const volume = $<HTMLInputElement>("volume");
const musicVolume = $<HTMLInputElement>("music");
const soundButton = $<HTMLButtonElement>("sound");
sensitivity.value = String(settings.mouseSensitivity);
invert.checked = settings.invertPitch;
volume.value = String(settings.volume);
musicVolume.value = String(settings.music);
showSound();

function applySettings(): void {
  settings.mouseSensitivity = Number(sensitivity.value);
  settings.invertPitch = invert.checked;
  saveSettings(settings);
}
for (const control of [sensitivity, invert]) control.addEventListener("input", applySettings);

function showSound(): void {
  soundButton.setAttribute("aria-pressed", String(!settings.muted));
  $("sound-label").textContent = settings.muted ? "SOUND OFF" : "SOUND ON";
}

function soundChanged(): void {
  saveSettings(settings);
  showSound();
  game.soundChanged();
  musicChanged();
}

function toggleSound(): void {
  settings.muted = !settings.muted;
  // Switching on with the slider at zero would change nothing.
  if (!settings.muted && settings.volume === 0) {
    settings.volume = 0.8;
    volume.value = "0.8";
  }
  soundChanged();
}
soundButton.addEventListener("click", toggleSound);
volume.addEventListener("input", () => {
  settings.volume = Number(volume.value);
  settings.muted = settings.volume === 0;
  soundChanged();
});

musicVolume.addEventListener("input", () => {
  settings.music = Number(musicVolume.value);
  saveSettings(settings);
  musicChanged();
});

const levels = document.querySelectorAll<HTMLButtonElement>("#levels button");
function showLevel(): void {
  for (const b of levels) b.setAttribute("aria-pressed", String(b.dataset.level === settings.difficulty));
}
for (const button of levels) {
  button.addEventListener("click", () => {
    if (settings.difficulty === button.dataset.level) return;
    settings.difficulty = button.dataset.level as Difficulty;
    saveSettings(settings);
    showLevel();
    // A different opponent means a new match.
    game.startMatch();
    if (!$("restart").hidden) flyButton.textContent = "FIGHT";
  });
}
showLevel();

addEventListener("keydown", (e) => {
  if (e.code === "KeyM" && !e.repeat) toggleSound();
});

if (import.meta.env.DEV) Object.assign(window, { game, music });
