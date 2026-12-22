/** How one round's place looks. The rules are the same everywhere. */
export interface World {
  id: string;
  name: string;
  /** Light it throws on ships and cockpit, and its colour in metal reflections. */
  light: number;
  reflection: number;
  /** Glow around the edge of the disc. */
  rim: number;
  /** Colour on the navigation screen. */
  chart: string;
  /** Colour of the gun sight where the usual green would not stand out. */
  sight?: number;
  /** Which texture colours shine by themselves: weights for red, green and blue ... */
  glowWeights: [number, number, number];
  /** ... and where the weighted sum starts and stops counting as light. */
  glowRange: [number, number];
  glowStrength: number;
  /** Brightness of everything that does not shine. */
  daylight: number;
}

/** Five worlds, because a match to three wins never lasts more than five rounds. */
export const WORLDS: World[] = [
  {
    id: "lava",
    name: "LAVA WORLD",
    light: 0xff6a1a,
    reflection: 0xff7a18,
    rim: 0xff8628,
    chart: "#ff5a00",
    glowWeights: [1, 0, -1],
    glowRange: [0.06, 0.45],
    glowStrength: 1.5,
    daylight: 1,
  },
  {
    id: "ice",
    name: "ICE WORLD",
    light: 0x58c8ff,
    reflection: 0x3cb8ff,
    rim: 0x38b4ff,
    chart: "#8fe4ff",
    glowWeights: [-1, 0.2, 1],
    glowRange: [0.35, 0.8],
    glowStrength: 0.8,
    daylight: 0.42,
  },
  {
    id: "storm",
    name: "STORM GIANT",
    light: 0xd08bff,
    reflection: 0xffc21a,
    rim: 0xa044ff,
    chart: "#c56bff",
    glowWeights: [0, 1, 0.3],
    glowRange: [0.45, 1],
    glowStrength: 0.6,
    daylight: 0.95,
  },
  {
    id: "machine",
    name: "MACHINE WORLD",
    light: 0xffb52e,
    reflection: 0xffb01c,
    rim: 0xffb224,
    chart: "#ffc400",
    glowWeights: [1, 0, -1],
    glowRange: [0.05, 0.4],
    glowStrength: 2,
    daylight: 1.5,
  },
  {
    id: "toxic",
    name: "TOXIC WORLD",
    light: 0x86ff2a,
    reflection: 0x5cff10,
    rim: 0x6cff20,
    chart: "#62ff1a",
    sight: 0xffffff,
    glowWeights: [-0.6, 1, -0.3],
    glowRange: [0.08, 0.4],
    glowStrength: 1.1,
    daylight: 1.5,
  },
];

/** Hands out the worlds in random order; none repeats until all have been used. */
export class WorldDeck {
  private deck: World[] = [];

  constructor(private readonly random: () => number = Math.random) {}

  /** `usable` can skip worlds whose pictures are still loading. */
  draw(usable: (world: World) => boolean, previous?: World): World | undefined {
    if (this.deck.length === 0) this.shuffle();
    let i = this.deck.findIndex((w) => w !== previous && usable(w));
    if (i < 0) {
      this.shuffle();
      i = this.deck.findIndex((w) => w !== previous && usable(w));
    }
    return i < 0 ? undefined : this.deck.splice(i, 1)[0];
  }

  shuffle(): void {
    this.deck = [...WORLDS];
    for (let i = this.deck.length - 1; i > 0; i--) {
      const j = Math.floor(this.random() * (i + 1));
      [this.deck[i], this.deck[j]] = [this.deck[j], this.deck[i]];
    }
  }
}
