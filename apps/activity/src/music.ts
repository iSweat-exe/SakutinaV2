import { useEffect, useRef } from "react";

import cartoonsMelodies from "./music/cartoons-melodies.mp3";
import gameTheme from "./music/game-theme.mp3";
import littleAdventureComedy from "./music/little-adventure-comedy.mp3";
import youngExplorers from "./music/young-explorers.mp3";

/**
 * The background tracks, all normalised to -18 LUFS by `tools/normalize-music.sh`: at the same volume setting none is
 * louder than another, so the player never has to compensate. Adding a track = running that script, then listing it here.
 */
export const TRACKS: readonly string[] = [gameTheme, youngExplorers, littleAdventureComedy, cartoonsMelodies];

/** A fresh random order that never starts with the track that just played. */
export function shuffled(count: number, previous: number | null, random: () => number = Math.random): number[] {
  const order = Array.from({ length: count }, (_, index) => index);

  for (let index = count - 1; index > 0; index--) {
    const swap = Math.floor(random() * (index + 1));

    [order[index], order[swap]] = [order[swap]!, order[index]!];
  }

  if (count > 1 && order[0] === previous) [order[0], order[1]] = [order[1]!, order[0]!];

  return order;
}

/** Perceived loudness is not linear: squaring the slider gives a natural feel and a quiet low end. */
export const gainOf = (volume: number): number => Math.min(1, Math.max(0, volume)) ** 2;

/**
 * Plays the tracks one after the other, in a random order, forever. Browsers (and Discord's iframe) refuse sound before
 * a click or key press, so the first gesture starts it; a volume of 0 pauses instead of playing silence.
 * `volume` is the music's final volume from 0 to 1 (master × music, see `effectiveVolume`).
 */
export function useMusic(volume: number, tracks: readonly string[] = TRACKS): void {
  const audio = useRef<HTMLAudioElement | null>(null);
  const queue = useRef<number[]>([]);
  const last = useRef<number | null>(null);
  const unlocked = useRef(false);
  const wanted = useRef(volume);

  wanted.current = volume;

  useEffect(() => {
    if (tracks.length === 0) return;

    const element = new Audio();
    audio.current = element;

    const playNext = () => {
      if (queue.current.length === 0) queue.current = shuffled(tracks.length, last.current);

      last.current = queue.current.shift()!;
      element.src = tracks[last.current]!;
      element.volume = gainOf(wanted.current);

      if (wanted.current > 0) void element.play().catch(() => undefined);
    };

    const unlock = () => {
      if (unlocked.current) return;

      unlocked.current = true;
      removeEventListener("pointerdown", unlock);
      removeEventListener("keydown", unlock);

      if (!element.src) playNext();
      else if (wanted.current > 0) void element.play().catch(() => undefined);
    };

    element.addEventListener("ended", playNext);
    addEventListener("pointerdown", unlock);
    addEventListener("keydown", unlock);

    return () => {
      removeEventListener("pointerdown", unlock);
      removeEventListener("keydown", unlock);
      element.removeEventListener("ended", playNext);
      element.pause();
      element.removeAttribute("src");
      audio.current = null;
      unlocked.current = false;
    };
  }, [tracks]);

  useEffect(() => {
    const element = audio.current;

    if (!element || !unlocked.current) return;

    element.volume = gainOf(volume);

    if (volume === 0) element.pause();
    else if (element.paused && element.src) void element.play().catch(() => undefined);
  }, [volume]);
}
