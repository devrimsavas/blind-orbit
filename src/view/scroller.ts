/**
 * The scrolling message of the title screen, in the style of the 1980s:
 * a 5x7 pixel font on a tiny canvas, enlarged without smoothing.
 */
const TEXT = [
  "BLIND ORBIT",
  "A 3D TRIBUTE TO SPACEWAR, WRITTEN BY BILL SEILER FOR THE IBM PC IN 1985",
  "TWO SHIPS, ONE PLANET, PHASERS AND PHOTON TORPEDOES IN 640 X 200 PIXELS",
  "HE GAVE HIS GAME AWAY AND ASKED FOR 20 DOLLARS ONLY IF YOU ENJOYED IT",
  "ITS ANCESTOR IS SPACEWAR! FROM MIT, 1962, ONE OF THE FIRST VIDEO GAMES EVER",
  "NOW YOU SIT IN THE COCKPIT",
  "FLY OUT ON ONE SIDE AND YOU COME BACK ON THE OTHER, AND SO DO YOUR TORPEDOES",
  "RESPECT TO THE MASTERS",
].join("   *   ");

/** Five columns per letter, lowest bit on top. */
const FONT: Record<string, string> = {
  A: "7e1111117e", B: "7f49494936", C: "3e41414122", D: "7f4141221c", E: "7f49494941",
  F: "7f09090901", G: "3e4149497a", H: "7f0808087f", I: "00417f4100", J: "2040413f01",
  K: "7f08142241", L: "7f40404040", M: "7f020c027f", N: "7f0408107f", O: "3e4141413e",
  P: "7f09090906", Q: "3e4151215e", R: "7f09192946", S: "4649494931", T: "01017f0101",
  U: "3f4040403f", V: "1f2040201f", W: "3f4038403f", X: "6314081463", Y: "0708700807",
  Z: "6151494543", 0: "3e5149453e", 1: "00427f4000", 2: "4261514946", 3: "2141454b31",
  4: "1814127f10", 5: "2745454539", 6: "3c4a494930", 7: "0171090503", 8: "3649494936",
  9: "064949291e", "!": "00005f0000", ",": "0050300000", "*": "14083e0814",
};

const HEIGHT = 20;
const ADVANCE = 6;
/** Pixels per second on the tiny canvas. */
const SPEED = 62;
/** Colour of each of the seven rows of a letter, like the raster bars of old demos. */
const ROWS = ["#ffffff", "#19f0ff", "#19f0ff", "#ffd500", "#ffd500", "#ff5a00", "#ff2a8c"];

export function startScroller(canvas: HTMLCanvasElement): () => void {
  const strip = document.createElement("canvas");
  strip.width = TEXT.length * ADVANCE;
  strip.height = 7;
  const ink = strip.getContext("2d")!;
  [...TEXT].forEach((letter, i) => {
    const columns = FONT[letter];
    if (!columns) return;
    for (let x = 0; x < 5; x++) {
      const bits = parseInt(columns.slice(2 * x, 2 * x + 2), 16);
      for (let y = 0; y < 7; y++) {
        if (!(bits & (1 << y))) continue;
        ink.fillStyle = ROWS[y];
        ink.fillRect(i * ADVANCE + x, y, 1, 1);
      }
    }
  });

  const ctx = canvas.getContext("2d")!;
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const begin = performance.now();
  let request = 0;
  const draw = (now: number) => {
    const time = Math.max(0, now - begin) / 1000;
    // As many tiny pixels as fit, so letters keep their size on every screen.
    const width = Math.ceil((canvas.clientWidth / Math.max(1, canvas.clientHeight)) * HEIGHT);
    if (canvas.width !== width || canvas.height !== HEIGHT) {
      canvas.width = width;
      canvas.height = HEIGHT;
    }
    ctx.clearRect(0, 0, width, HEIGHT);
    // Enters at the right edge, leaves completely, then starts again.
    const offset = Math.floor((time * SPEED) % (strip.width + width)) - width;
    for (let x = 0; x < width; x++) {
      const from = offset + x;
      if (from < 0 || from >= strip.width) continue;
      // Whole letters ride the wave, so none is torn apart.
      const wave = calm ? 0 : Math.round(5 * Math.sin((x - (from % ADVANCE)) * 0.045 + time * 3.2));
      ctx.drawImage(strip, from, 0, 1, 7, x, 6 + wave, 1, 7);
    }
    request = requestAnimationFrame(draw);
  };
  request = requestAnimationFrame(draw);
  return () => cancelAnimationFrame(request);
}
