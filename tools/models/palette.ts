// Colours of the exterior concept art, applied on top of the grey panel texture.
// How metallic each colour is: 0 is paint, 1 is bare satin metal.
export const metalness = (color: number): number => (color === STEEL ? 1 : color === DARK ? 0.45 : 0);

export const WHITE = 0xf4f8ff;
export const STEEL = 0x8d9aaa;
export const DARK = 0x39424f;
export const RUBBER = 0x141a22;
export const BLUE = 0x0a5cff;
