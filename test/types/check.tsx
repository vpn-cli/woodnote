// Type tests: this file must compile, and each @ts-expect-error must catch a mistake.
import { defineSound, playSound, type PlayableSound } from "woodnote";
import { SoundToggle, useSoundCues } from "woodnote/react";

declare module "woodnote" {
  interface CustomSounds {
    coin: true;
  }
}

playSound("tap");
playSound("coin");
playSound(defineSound("bubble", { play: ({ mallet, note }) => mallet(note(5)) }));
// @ts-expect-error a name that is neither built in nor registered
playSound("coyn");

const named: PlayableSound[] = ["select", "coin"];

export function Page() {
  useSoundCues();
  return (
    <main data-sound="none">
      <button data-sound="coin">Collect</button>
      <button data-sound="custom">Mine</button>
      <button data-sound={named[0]}>Choose</button>
      {/* @ts-expect-error a typo in data-sound */}
      <button data-sound="coyn">Typo</button>
      <SoundToggle className="sound" />
    </main>
  );
}
