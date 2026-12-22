import { Matrix4 } from "three";

// Shared by the baked dashboard body and the live screens that sit in it.

/** The dashboard leans back so that it faces the pilot. */
export const DASH_FRAME = new Matrix4()
  .makeRotationX(-0.3)
  .setPosition(0, -0.5, -0.95);

export const NAV_Y = 0.062;
export const GAUGE_X = 0.325;
export const GAUGE_Y = 0.032;
export const GAUGE_WIDTH = 0.172;
export const GAUGE_HEIGHT = 0.212;

/** The two wide energy keys sit right below the gauges they fill. */
export const TRANSFER_WIDTH = 0.172;
export const TRANSFER_HEIGHT = 0.076;
export const BUTTON_Y = -0.165;
export const BUTTON_STEP = 0.09;
