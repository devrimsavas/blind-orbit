import { existsSync } from "node:fs";
import { expect, it } from "vitest";
import { WorldDeck, WORLDS, type World } from "../src/view/worlds";

it("visits every world once in a full match", () => {
  for (let i = 0; i < 50; i++) {
    const deck = new WorldDeck();
    const seen = Array.from({ length: 5 }, () => deck.draw(() => true));
    expect(new Set(seen).size).toBe(5);
  }
});

it("never shows the same world twice in a row, even while others are loading", () => {
  const deck = new WorldDeck();
  let previous: World | undefined;
  for (let i = 0; i < 200; i++) {
    const next = deck.draw((w) => w.id !== "ice", previous);
    expect(next).toBeDefined();
    expect(next).not.toBe(previous);
    expect(next!.id).not.toBe("ice");
    previous = next;
  }
  expect(deck.draw(() => false)).toBeUndefined();
});

it("ships both pictures of every world", () => {
  for (const { id } of WORLDS) {
    for (const part of ["planet", "sky"]) expect(existsSync(`public/textures/${id}_${part}.jpg`)).toBe(true);
  }
});
