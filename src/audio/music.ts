/** Seconds in which the end of the piece and its new beginning overlap. */
const OVERLAP = 8;
/** Seconds of dying away at the end of the file, left out so the music never sinks into silence. */
const TAIL = 7.8;
/** Share of full volume: calm in the menu, only a background while the pilot has to listen for the enemy. */
const IN_MENU = 0.6;
const IN_FIGHT = 0.28;
/** Seconds a change of volume takes. */
const FADE = 1.5;
const TICK = 0.05;

/**
 * Background music without an audible seam: two players take turns and overlap.
 * The file is streamed, so the game does not wait for it.
 */
export class Music {
  private readonly players: HTMLAudioElement[];
  private current = 0;
  private started = false;
  private suspended = false;
  private fighting = false;
  private volume = 1;
  private level = 0;

  constructor(url: string) {
    this.players = [0, 1].map((i) => {
      const player = new Audio(url);
      // The second one is needed only after minutes.
      player.preload = i === 0 ? "auto" : "none";
      player.volume = 0;
      return player;
    });
    // Not requestAnimationFrame: that one stops while the picture is in a headset.
    window.setInterval(() => this.tick(), TICK * 1000);
    this.start();
    // Browsers keep a page silent until the visitor does something.
    const events = ["keydown", "pointerdown", "pointerup"] as const;
    const wake = () => {
      if (this.started) for (const event of events) removeEventListener(event, wake, true);
      else this.start();
    };
    for (const event of events) addEventListener(event, wake, true);
  }

  /** `volume` 0 .. 1; at zero the music stops where it is. */
  setVolume(volume: number): void {
    this.volume = volume;
  }

  setFighting(fighting: boolean): void {
    this.fighting = fighting;
  }

  /** Silent while the page is in the background. */
  setSuspended(suspended: boolean): void {
    this.suspended = suspended;
  }

  private start(): void {
    this.players[this.current].play().then(
      () => (this.started = true),
      () => undefined,
    );
  }

  private tick(): void {
    if (!this.started) return;
    const silent = this.suspended || this.volume === 0;
    const target = silent ? 0 : this.volume * (this.fighting ? IN_FIGHT : IN_MENU);
    const step = TICK / FADE;
    this.level += Math.max(-step, Math.min(step, target - this.level));

    let player = this.players[this.current];
    if (silent && this.level < 0.001) {
      for (const p of this.players) if (!p.paused) p.pause();
      return;
    }
    if (player.duration - player.currentTime < TAIL + OVERLAP || player.ended) {
      this.current = 1 - this.current;
      player = this.players[this.current];
      player.currentTime = 0;
    }
    if (player.paused) void player.play().catch(() => undefined);
    const other = this.players[1 - this.current];
    const isLeaving = other.currentTime > 0 && player.currentTime < OVERLAP;
    if (isLeaving && other.paused) void other.play().catch(() => undefined);
    if (!isLeaving && other.currentTime > 0) {
      other.pause();
      other.currentTime = 0;
    }
    // Equal power, so the middle of the overlap is as loud as the rest.
    const arrival = isLeaving ? player.currentTime / OVERLAP : 1;
    player.volume = this.level * Math.sin((arrival * Math.PI) / 2);
    other.volume = this.level * Math.cos((arrival * Math.PI) / 2);
  }
}
