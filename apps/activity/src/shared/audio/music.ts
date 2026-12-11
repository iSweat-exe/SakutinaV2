import { useEffect, useRef } from "react";

import cartoonsMelodies from "./tracks/cartoons-melodies.mp3";
import gameTheme from "./tracks/game-theme.mp3";
import littleAdventureComedy from "./tracks/little-adventure-comedy.mp3";
import youngExplorers from "./tracks/young-explorers.mp3";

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

/** Length of the fade at the start and at the end of every track. */
export const FADE_SECONDS = 2.5;
const FADE_STEP_MS = 50;

/**
 * Gain from 0 to 1 at `time` seconds of a track lasting `duration`: it rises over the first `fade` seconds and falls over
 * the last ones, so a track never starts or stops abruptly. Without a known duration only the rise applies.
 */
export function fadeEnvelope(time: number, duration: number, fade: number = FADE_SECONDS): number {
  const rise = Math.min(1, Math.max(0, time / fade));
  const fall = Number.isFinite(duration) && duration > 0 ? Math.min(1, Math.max(0, (duration - time) / fade)) : 1;

  return Math.min(rise, fall);
}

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

    // `volume` is the player's setting; the envelope fades each track in and out on top of it. Updated every 50 ms
    // (`timeupdate` is too coarse for a smooth fade) and only while something plays.
    const apply = () => {
      element.volume = gainOf(wanted.current) * fadeEnvelope(element.currentTime, element.duration);
    };
    const ticker = setInterval(apply, FADE_STEP_MS);

    const playNext = () => {
      if (queue.current.length === 0) queue.current = shuffled(tracks.length, last.current);

      last.current = queue.current.shift()!;
      element.src = tracks[last.current]!;
      // Starts silent: the envelope raises it as the track begins, instead of a click at full volume.
      element.volume = 0;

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
      clearInterval(ticker);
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

    element.volume = gainOf(volume) * fadeEnvelope(element.currentTime, element.duration);

    if (volume === 0) element.pause();
    else if (element.paused && element.src) void element.play().catch(() => undefined);
  }, [volume]);
}
