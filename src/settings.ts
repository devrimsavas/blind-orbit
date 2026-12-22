import type { Difficulty } from "./sim/computerPilot";

export interface Settings {
  /** 0.3 .. 2 */
  mouseSensitivity: number;
  invertPitch: boolean;
  muted: boolean;
  /** 0 .. 1 */
  volume: number;
  /** 0 .. 1, on top of `volume`. */
  music: number;
  difficulty: Difficulty;
}

const KEY = "blind-orbit.settings";
const DEFAULTS: Settings = { mouseSensitivity: 1, invertPitch: false, muted: false, volume: 0.8, music: 0.8, difficulty: "normal" };

export function loadSettings(): Settings {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") };
  } catch {
    return { ...DEFAULTS };
  }
}

export function saveSettings(settings: Settings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    // Storage can be blocked inside an iframe; the game works without it.
  }
}
