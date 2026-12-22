import "./style.css";
import { Game } from "./game";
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
);

function setFlying(flying: boolean): void {
  game.flying = flying;
  game.input.reset();
  menu.hidden = flying;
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

flyButton.addEventListener("click", () => void lockMouse());
$("restart").addEventListener("click", () => {
  game.startMatch();
  void lockMouse();
});
document.addEventListener("pointerlockchange", () => {
  if (!game.renderer.xr.isPresenting) setFlying(document.pointerLockElement !== null);
});

if (navigator.xr) {
  void navigator.xr.isSessionSupported("immersive-vr").then((supported) => {
    vrButton.hidden = !supported;
    $("vr-controls").hidden = !supported;
  });
}
vrButton.addEventListener("click", async () => {
  message.textContent = "";
  try {
    const session = await navigator.xr!.requestSession("immersive-vr");
    session.addEventListener("end", () => setFlying(false));
    await game.renderer.xr.setSession(session);
    setFlying(true);
  } catch {
    message.textContent = "Could not start VR on this device.";
  }
});

const sensitivity = $<HTMLInputElement>("sensitivity");
const invert = $<HTMLInputElement>("invert");
const mute = $<HTMLInputElement>("mute");
sensitivity.value = String(settings.mouseSensitivity);
invert.checked = settings.invertPitch;
mute.checked = settings.muted;

function applySettings(): void {
  settings.mouseSensitivity = Number(sensitivity.value);
  settings.invertPitch = invert.checked;
  settings.muted = mute.checked;
  game.sound.muted = settings.muted;
  saveSettings(settings);
}
for (const control of [sensitivity, invert, mute]) control.addEventListener("input", applySettings);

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
  if (e.code === "KeyM" && game.flying) {
    mute.checked = !mute.checked;
    applySettings();
  }
});

if (import.meta.env.DEV) Object.assign(window, { game });
