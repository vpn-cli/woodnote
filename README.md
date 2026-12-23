# woodnote

Interface sounds for the web, made with the Web Audio API: wooden taps, marimba and music-box notes, all in one key. Call `attachSounds()` and every button, link, tab and switch on the page makes a fitting sound, picked from what the control already tells screen readers. Visitors get a switch that turns sound off and remembers it. There are no audio files to load and no dependencies. Minified and gzipped, `playSound` alone adds 8.7 kB to a page, `attachSounds` with a sound switch 11.2 kB, and everything 12.3 kB; a bundler leaves out the React parts and the file export unless you use them.

Every tuned sound except `error` comes from one pentatonic scale, D major unless you pick another, so any two of them, together or one after the other, sound right. Four kits change the instruments without changing the tune, and [sounds of your own](#your-own-sounds) are made from the same instruments. For apps, games and video, the sounds [come as WAV files](#audio-files) too. Sounds drift a little each time they play, so one heard twenty times is never quite the same twice.

**[Hear every sound](https://vpn-cli.github.io/woodnote/)** · [What changed](CHANGELOG.md) · [How it works](docs/how-it-works.md)

## Why woodnote

Other libraries play sounds; woodnote decides which sound a page should make, and when.

- **use-sound** and **Howler.js** play audio files you supply. They suit a sound you recorded or bought, and you pick and wire up each one, and the files have to load.
- **ZzFX** makes retro sound effects from a few numbers, in under a kilobyte. Which sound goes with which control, and when it may play, is up to you.
- **Tone.js** is a framework for making music in the browser, with synths, effects and a transport; far more than interface sounds need.

woodnote hears presses on its own and picks each sound from the control's role and state, so a switch turning on sounds different from one turning off. Every sound is in one key, so any two agree. It holds sounds back until the browser allows audio rather than letting them pile up and play together on the first press, plays each press once however many listeners surround it, and gives visitors a switch whose choice every open tab follows.

## Install

```sh
npm i woodnote
```

## Quick start

```js
import { attachSounds, bindSoundToggle, playSound } from "woodnote";

// Every button, link, tab, switch and checkbox on the page now makes a fitting sound.
attachSounds();

// A button that turns sound on and off for the visitor.
bindSoundToggle(document.querySelector("#sound"));

// Play one yourself for things that aren't presses.
form.addEventListener("submit", () => playSound("success"));
```

Sounds are on until the visitor turns them off, and that choice is remembered in `localStorage`, and followed at once by every other open tab of the site. To start with them off, so only a visitor who turns them on hears anything, call `configureSound({ defaultOn: false })`; a choice the visitor has already made is kept either way. Browsers usually allow sound only after the first press on a page, so nothing plays before that. A sound asked for before then is dropped rather than played late with that press; for one that should wait, such as a sound for the page arriving, give it longer: `playSound("landing", { waitMs: 8000 })`. After 30 seconds with nothing to play, woodnote suspends its audio so the sound card can rest. The next sound wakes it, and with sound on it starts waking as the mouse or focus moves, so the next press isn't heard late.

### Without a bundler

```html
<script type="module">
  import { attachSounds } from "https://cdn.jsdelivr.net/npm/woodnote@1/+esm";
  attachSounds();
</script>
```

### React

```jsx
import { SoundToggle, useSoundCues } from "woodnote/react";

function App() {
  useSoundCues();
  return <SoundToggle className="sound-switch" />;
}
```

[A runnable example](examples/react) has tabs, a switch, a disclosure and a save button; [open it in StackBlitz](https://stackblitz.com/github/vpn-cli/woodnote/tree/main/examples/react) to try it without installing anything.

`<SoundToggle />` is a sound switch for visitors: a `<button role="switch">` with a speaker icon and the word "Sound". Its `aria-checked` follows the setting, and a press plays `sound-on` or `sound-off`. It has no styles of its own, so give it a `className` and style `[aria-checked="true"]`. It takes any button props and a ref, and these:

| Prop       | What it does                                                                          |
| ---------- | ------------------------------------------------------------------------------------- |
| `label`    | What the switch is called, shown beside the icon. Default `"Sound"`                   |
| `iconOnly` | Shows only the icon; `label` becomes its `aria-label`                                 |
| `children` | Content in place of the icon and label: a node, or a function of `on`                 |
| `onChange` | Called with the new setting after each press                                          |
| `onClick`  | Runs before the switch changes; `event.preventDefault()` keeps the setting as it is   |

```jsx
<SoundToggle iconOnly label="Interface sounds" />
<SoundToggle>{(on) => (on ? "Mute" : "Unmute")}</SoundToggle>
```

`SoundIcon` is the same speaker on its own, `<SoundIcon on={on} />`, for a switch of your own. For that, `useSoundEnabled()` returns `[on, toggle]`; mark the button `data-sound="custom"` so `useSoundCues` doesn't play a second sound over `sound-on` or `sound-off`.

`useSoundCues()` listens to the whole page while the component is mounted. Pass a ref to listen only inside one element: `useSoundCues(ref)`, which starts once the element is there, even if it appears after the first render. A second argument takes the same options as `attachSounds`: `useSoundCues(null, { hover: true })`. For an element that comes and goes on its own schedule, such as one a child component decides to show, give it `useSoundCuesRef()` as its ref: `<section ref={useSoundCuesRef()}>`.

For [a woodnote of your own](#more-than-one-woodnote-on-a-page), wrap the components in `<WoodnoteProvider value={woodnote}>`, and the hooks and `<SoundToggle />` inside use it; `useWoodnote()` returns the one in use.

In Next.js and other React Server Components setups, `<SoundToggle />` can go straight into a server component, such as your root layout. The hooks, like any hooks, need a client component (one marked `"use client"`), such as a provider in that layout. On the server, playing and listening do nothing, and `useSoundEnabled` renders sounds as on, or as off with `defaultOn: false`. For that, call `configureSound` in a module the server loads too, such as the top of that provider's file.

### Vue, Svelte and the rest

`attachSounds()` listens at the document, so it hears controls however they were rendered, including ones added later and ones inside open shadow roots, such as a design system's custom elements. `data-sound` on a custom element names the sound of the control drawn inside it: `<my-button data-sound="copy">`. Call it once in the browser, and call what it returns to stop.

```js
// Vue
import { onBeforeUnmount, onMounted } from "vue";
import { attachSounds } from "woodnote";

let detach;
onMounted(() => (detach = attachSounds()));
onBeforeUnmount(() => detach());
```

```svelte
<!-- Svelte -->
<script>
  import { onMount } from "svelte";
  import { attachSounds } from "woodnote";

  onMount(() => attachSounds());
</script>
```

## How presses are heard

`attachSounds()` picks each sound from what the control already tells screen readers, so most pages need no sound code at all.

| The control                                       | The sound                                                                             |
| ------------------------------------------------- | ------------------------------------------------------------------------------------- |
| A button or link                                  | `tap`                                                                                 |
| A tab, radio or option (`role="tab"` and so on)   | `select`, with a note set by its place in the group                                   |
| The tab or option already chosen                  | `tap`                                                                                 |
| `role="switch"`, `role="checkbox"`                | `select` when it turns on, `deselect` when it turns off                               |
| A menu's items (`role="menuitem"` and its kinds)  | `tap`; a checkbox item turns on and off, a radio item is chosen like a tab            |
| `aria-pressed` buttons side by side               | act as one choice, like tabs                                                          |
| A single `aria-pressed` button                    | acts as a switch                                                                      |
| `<summary>` or `aria-expanded`                    | `expand` or `collapse`                                                                |
| `<input type="radio">`, `<input type="checkbox">` | heard when they change, by click or arrow key, once even with `role="switch"`         |
| `<select>`                                        | `select` when its choice changes, with a note set by the option's place               |
| Arrow keys in a tab list, radio group or list box | `select` when they move the choice; moving focus alone is silent                      |
| `<input type="range">`                            | `slide` as it moves, once for each tenth of its range, its note rising with the value |
| Disabled (`disabled` or `aria-disabled="true"`)   | nothing                                                                               |

Each sound comes from the side of the screen the press was on. Keyboard presses (Enter and Space) are heard too, on native controls and on ones drawn with a role, such as a `<div role="switch">`. On a touch screen a press is heard when the finger lifts, so a finger that lands on a link to scroll the page makes no sound.

Hover sounds are off unless you ask for them, since a page with many controls makes a lot of them:

```js
attachSounds(document, { hover: true });
```

Then a faint `hover` plays as the mouse moves onto anything that would make a sound when pressed, once per control. It is heard only after the visitor's first press, because a browser won't start audio for a hover. Touch screens never hover. Inside an `attachSounds` nested in this one, that one's own options apply, so give it `hover: true` too for hover sounds there.

To choose the sound yourself, use data attributes:

```html
<button data-sound="copy">Copy link</button>
<button data-sound="select" data-sound-step="3">Fourth note</button>

<!-- Silent, along with everything inside it: -->
<div data-sound="none">...</div>

<!-- Same, for a control that plays its own sound in code: -->
<button data-sound="custom">...</button>
```

## Sound and accessibility

Sounds help some visitors, who hear a press land without looking, and bother others, and anyone may be somewhere quiet. So:

- **Give visitors the switch.** `bindSoundToggle` or `<SoundToggle />` makes a real `role="switch"` button with `aria-checked`. The choice is remembered and followed at once by every open tab, and turning sound off stops whatever is playing.
- **Start silent where sound would surprise.** `configureSound({ defaultOn: false })` plays nothing until the visitor turns sound on.
- **Never let a sound say something alone.** An error still needs its message on screen, for anyone with sound off or who can't hear it.
- **Mind the tune on arrival.** [WCAG 2.2, success criterion 1.4.2](https://www.w3.org/WAI/WCAG22/Understanding/audio-control.html) asks that audio which plays on its own for more than 3 seconds can be stopped. Sounds that answer a press don't play on their own, and every one but `landing` fades to 40 dB under its peak within 3 seconds. If `landing` plays as the page arrives, keep a sound switch on the page.

The sounds follow the roles and states a screen reader announces, so what a visitor hears agrees with what it says: a switch turning on plays `select` and turning off `deselect`, and a disabled control is silent. They are quiet, with peaks between about -16 and -34 dBFS (`landing` near -8), so they sit under whatever else the page plays.

## The sounds

| Name                        | What it is                                                                          |
| --------------------------- | ----------------------------------------------------------------------------------- |
| `tap`                       | A soft wooden tick, for any press                                                   |
| `hover`                     | The faintest brush of air, as the mouse reaches a control (only with `hover: true`) |
| `select`                    | A mallet note that climbs with `step`, for one option of several                    |
| `deselect`                  | A lower, shorter note                                                               |
| `slide`                     | A short, quiet note that climbs two octaves with `step` (0 to 10), for a slider     |
| `expand`, `collapse`        | Air rising into a note, air falling into a lower one                                |
| `open`, `close`             | Something lifting off the page and settling back                                    |
| `next`, `prev`              | Air moving right or left, then a note                                               |
| `play`, `pause`             | Two notes rising, two notes falling                                                 |
| `page-out`                  | Leaving a page: air rising over a low chord                                         |
| `page-in`                   | Arriving on a page: two tines, a different pair for each `step`                     |
| `theme-dark`, `theme-light` | A lamp's pull cord, then notes falling or rising as the light changes               |
| `sound-on`, `sound-off`     | Three tines rising, two notes falling                                               |
| `success`                   | Two tines rising                                                                    |
| `copy`                      | A click and two high tines                                                          |
| `send`                      | Air rushing up and away, a note and a far tine, for something sent                  |
| `receive`                   | Two tines falling into place, for something arriving                                |
| `notice`                    | A single note                                                                       |
| `warning`                   | One note twice, firm but still in the key, for something to check before going on   |
| `error`                     | Two notes falling, outside the key on purpose                                       |
| `grab`, `drop`              | A quick swish up, a soft low thud                                                   |
| `delete`                    | A dry crumple of air and two notes dropping a fifth                                 |
| `undo`                      | `delete` backwards: air rising and the same two notes climbing back                 |
| `key`                       | A key press                                                                         |
| `key-miss`                  | A duller, lower key, for a wrong letter                                             |
| `key-space`, `key-back`     | The space bar, and a light click for backspace                                      |
| `complete`                  | Three notes rising and a tine                                                       |
| `record`                    | Four notes rising and three tines                                                   |
| `added`                     | A marimba run that lands at 0.65s, for something flying into a list                 |
| `like`                      | A small pop, two notes struck together and a tine above them                        |
| `landing`                   | A slow marimba phrase over a deep bass, about five seconds long                     |

## Kits, keys and scales

```js
import { configureSound } from "woodnote";

configureSound({ kit: "felt", key: "A", scale: "minor" });
```

Every sound plays on the kit you choose, in the key and scale you choose. The defaults are `wood`, `D` and `major`, which is how woodnote has always sounded.

| Kit     | What it is                                                                        |
| ------- | --------------------------------------------------------------------------------- |
| `wood`  | Wooden bars, music-box tines and a marimba, in a small, warm room                 |
| `glass` | Taps on glass, small bells and a vibraphone, in a bright, open hall               |
| `felt`  | Muted notes, as if every hammer were wrapped in felt, in a small, dark room       |
| `chip`  | Square and triangle waves and stepped noise, like an old game console, almost dry |

The kits are balanced to about the same loudness as `wood`, so switching one doesn't make a page noticeably louder or quieter.

`key` is any of the twelve, written `"C"`, `"F#"` or `"Bb"` (sharps and flats both work). The root moves to within half an octave of D, so no key sits much higher or lower than another. `scale` is one of three pentatonic scales:

| Scale       | Semitones above the root | Sounds                        |
| ----------- | ------------------------ | ----------------------------- |
| `major`     | 0, 2, 4, 7, 9            | Bright and settled            |
| `minor`     | 0, 3, 5, 7, 10           | Darker and calmer             |
| `suspended` | 0, 2, 5, 7, 10           | Open, neither major nor minor |

In every scale, `error` plays two falling notes just outside it. A kit, key or scale woodnote doesn't know is reported with `console.warn` and the current one kept. Changes apply to the next sound played, and a sound still ringing when the kit changes fades out. `KIT_NAMES`, `KEY_NAMES` and `SCALE_NAMES` list the accepted values.

## More than one woodnote on a page

```js
import { attachSounds, createWoodnote } from "woodnote";

const chat = createWoodnote({ kit: "glass", key: "A" });

attachSounds(); // the page, in wood
attachSounds(document.querySelector("#chat"), { woodnote: chat }); // the chat, in glass
chat.playSound("receive");
```

The functions woodnote exports belong to the page's own woodnote. `createWoodnote(config)` makes another, with its own kit, key, scale, volume and sounds, for a widget, an embedded app or a part of a page that should sound different. It takes what `configureSound` takes and has the same functions: `playSound`, `stopSounds`, `prepareSound`, `toggleSound`, `isSoundEnabled`, `setSoundEnabled`, `onSoundChange`, `configureSound`, `getSoundConfig`, `defineSound`, `hasSound` and `renderSound`.

- A press inside `#chat` is heard once, from the `attachSounds` nearest to it.
- A woodnote remembers the visitor's choice under the same `"woodnote"` key as the page unless you give it a `storageKey` of its own, so by default one switch turns every woodnote on the page on or off.
- `chat.defineSound(...)` makes a sound only `chat` plays, in place of any by the same name. `defineSound` from the package makes one every woodnote can play.
- `attachSounds`, `bindSoundToggle` and `exportSound` take `{ woodnote }`. In React, `<WoodnoteProvider value={chat}>` gives it to everything inside. Make it once, outside a component.
- Every woodnote plays through the page's one audio context, even woodnotes from two copies of the package in one bundle, so they start, rest and wake together.
- A woodnote needs no cleanup. Once your code stops referring to it and anything it was attached with is detached, nothing on the page keeps it alive, so it can be garbage-collected like any other object.

## Your own sounds

```js
import { defineSound, playSound } from "woodnote";

const coin = defineSound("coin", {
  room: 0.2,
  play({ mallet, chime, note }) {
    mallet(note(5));
    chime(note(10), { at: 0.08 });
  },
});

playSound(coin);
```

```html
<button data-sound="coin">Collect</button>
```

`defineSound(name, recipe)` makes a sound from the instruments woodnote's own sounds are made from. It plays in the key and scale in use, on the kit in use and in the same room, so it agrees with everything else. `playSound`, `renderSound` and `data-sound` all take its name.

`play` runs each time the sound plays, and gets the instruments. Each tuned one takes a frequency in hertz, and `note(n)` gives the notes of the scale, so the sound changes key along with the rest. Every instrument also takes `at`, when it starts in seconds after the sound does (default 0), and `level`, how loud from 0 to 2, where 1 is how loud woodnote's own sounds play it (default 1).

| Instrument            | What it is                                                   | Its other options, with defaults                                                       |
| --------------------- | ------------------------------------------------------------ | -------------------------------------------------------------------------------------- |
| `mallet(hz)`          | A short struck note: a wooden bar on `wood`                  | `decay`, how long it rings in seconds (0.4)                                            |
| `chime(hz)`           | A bright, ringing note: a music-box tine on `wood`           | `decay` (1.2); on `wood` and `glass`, `ratio` (4) and `brightness` (1.4)               |
| `marimba(hz)`         | A marimba note that rings on for seconds, for slow phrases   | `pan`, from -1 to 1 (low notes sit left, high ones right); `linger`, how much longer (1) |
| `bloom(hz)`           | A deep, soft swell of bass under a long sound                | `length` (4)                                                                           |
| `glow([hz, ...])`     | A held chord under a filter that opens or closes             | `length` (1); `from` and `to`, the filter in hertz (300 and 1500); `peak` (0.4)        |
| `air(hz)`             | A tick of filtered noise: the click of a tap or a key        | `length` (0.014); `q`, how narrow the band of noise is (2.6)                           |
| `swish(fromHz, toHz)` | Air moving past, swept from one frequency to another         | `length` (0.2); `q` (0.8); `peak` (0.5); `pan: [from, to]`                             |
| `blip(hz)`            | A short untuned blip in the kit's own waveform               | `decay` (0.04); `glideTo`, a frequency to slide to                                     |

`play` also gets:

- `note(n)`: the nth note of the scale in hertz. 0 is the key's root near D4, 5 is an octave up and -5 an octave down.
- `step`: the `step` the sound was played with, or 0. `mallet(note(5 + step))` climbs with an option's place in a row.
- `drift(amount)`: a number near 1, up to `amount` above or below it, different each time. `air(2400 * drift(0.1))` is never quite the same twice.

`room` is how much of the sound rings in the room, from 0 to 1. Woodnote's own sounds use from 0.02 for `hover` to 0.34 for `added`, and the default is 0.15.

Giving a built-in name replaces that sound everywhere: `defineSound("tap", ...)` changes every press `attachSounds` hears. Defining a name again replaces it too. `"none"` and `"custom"` can't be used, since they already mean something to `data-sound`. In TypeScript, add the names of your sounds to `CustomSounds`, and `playSound("coin")` and `data-sound="coin"` are checked like the built-in ones, so a mistyped name is caught:

```ts
declare module "woodnote" {
  interface CustomSounds {
    coin: true;
  }
}
```

The name `defineSound` returns works too, without that: `playSound(coin)`. With `woodnote/react` loaded, `data-sound` in JSX takes only a sound's name, `"none"` or `"custom"`.

A sound of your own can't break the page. If it throws, for instance because an instrument got a note's place (`mallet(5)`) where a frequency goes, the error is reported with `console.error` and the page carries on. Playing a name that doesn't exist is reported with `console.warn`.

## Audio files

Apps, games and videos can't run Web Audio, so woodnote can write its sounds as WAV files.

```sh
npm i -D woodnote node-web-audio-api
npx woodnote export --kit felt --key A
```

That writes every sound to a `woodnote-sounds` folder, as loud as a page plays it, from its first sample to where it falls silent. `select`, `slide` and `page-in` get a file for each of their notes, `select-0.wav` to `select-6.wav` and so on. To write only some, name them: `npx woodnote export tap success error`.

| Option            | What it does                                                                                    |
| ----------------- | ----------------------------------------------------------------------------------------------- |
| `--kit`, `--key`, `--scale` | The [kit, key and scale](#kits-keys-and-scales). Defaults `wood`, `D` and `major`     |
| `--out <folder>`  | Where the files go. Default `woodnote-sounds`                                                   |
| `--rate <hertz>`  | Samples per second. Default 48000                                                               |
| `--bits <depth>`  | 16 (default), 24, or 32 for floating point                                                      |
| `--normalize`     | Raises every file by the same amount, so the loudest peaks at -1 dBFS and the rest keep their balance |
| `--import <file>` | Loads a module first, such as one that calls `defineSound`, so [your own sounds](#your-own-sounds) are written too |
| `--seed <number>` | Writes the same files every time. Without it, each export is a little different, as each press on a page is |

Node has no Web Audio of its own, so the command renders with [node-web-audio-api](https://www.npmjs.com/package/node-web-audio-api), which needs Node 22 or newer. It is large, about 47 MB with a build for every platform, so woodnote doesn't install it for you. On Linux it needs PipeWire's and ALSA's libraries, which a desktop has; on a server or in CI, install them first (on Ubuntu 24.04, `sudo apt-get install libpipewire-0.3-0t64 libasound2t64`). To run the command once without installing either: `npx -p woodnote -p node-web-audio-api woodnote export`.

Sounds made for a page are quiet, with peaks around -20 dBFS, so they sit under everything else on it. In an app, use `--normalize`, or turn them up in your player. Like a press on a page, each file is a little different every time you export it, unless you give a seed: `--seed 1` writes the same files every time. In a browser, `exportSound(name, { seed })` makes the same sound each time too, though Chrome may round a few samples a step differently.

In a browser, `exportSound` makes the same file without installing anything. [The demo](https://vpn-cli.github.io/woodnote/) uses it to download every sound as a zip, in the kit, key and scale you pick.

```js
import { exportSound } from "woodnote";

const wav = await exportSound("success", { sampleRate: 44100 });
const url = URL.createObjectURL(new Blob([wav], { type: "audio/wav" }));
```

## API

```ts
import {
  playSound, // (name, { x?, step?, force?, volume?, waitMs? }) => void
  stopSounds, // () => void
  attachSounds, // (root?: Document | Element | ShadowRoot | null, { hover?, woodnote? }) => () => void
  bindSoundToggle, // (button, { onChange?, woodnote? }) => () => void
  toggleSound, // () => boolean
  isSoundEnabled, // () => boolean
  setSoundEnabled, // (on: boolean) => void
  onSoundChange, // (listener: (on: boolean) => void) => () => void
  configureSound, // ({ storageKey?, volume?, kit?, key?, scale?, defaultOn? }) => void
  getSoundConfig, // () => { storageKey, volume, kit, key, scale, defaultOn }
  prepareSound, // (force?: boolean) => void
  isSoundUnlocked, // () => boolean
  renderSound, // (name, { x?, step?, seed? }?, seconds?) => Promise<AudioBuffer>
  defineSound, // (name, { room?, play }) => name
  hasSound, // (name: string) => boolean
  createWoodnote, // (config?) => Woodnote
  exportSound, // (name, { step?, sampleRate?, bitDepth?, gain?, seed?, woodnote? }) => Promise<Uint8Array>
  encodeWav, // (audio, { bitDepth?, gain?, seed? }) => Uint8Array
  cueFor, // (element) => { name, step? } | null
  slideStep, // (input) => number
  SOUND_NAMES,
  KIT_NAMES,
  KEY_NAMES,
  SCALE_NAMES,
} from "woodnote";
```

- **`playSound(name, options)`** plays a sound. `x` is where it happened across the screen, from 0 (left) to 1 (right). `step` is its place in a row, which picks the note for `select` and `page-in`. `force` plays it even with sounds off, for something the visitor asked to hear. `volume`, from 0 to 1, plays it quieter than usual. `waitMs` is how long it may wait for the visitor's first press while the browser is holding audio (default 500); a sound for the page arriving can wait longer, and plays with that press. `Infinity` waits until audio starts, however long that takes.
- **`stopSounds()`** stops every sound that is playing, over 30 ms, and calls off any still waiting for audio to start. Sounds played after it are heard as usual.
- **`attachSounds(root, options)`** listens for presses, changes and slider moves under `root` (the whole document by default) and returns a function that stops listening. `{ hover: true }` adds [hover sounds](#how-presses-are-heard).
- **`bindSoundToggle(button, { onChange })`** makes a button the sound switch: `role="switch"`, an `aria-checked` that follows the setting, and `toggleSound()` on press. `attachSounds` leaves it alone, so a press is heard once. Returns a function that unbinds it.
- **`toggleSound()`** turns sounds on or off, remembers the choice and returns it. It plays `sound-on`, or stops whatever is playing and plays `sound-off`.
- **`setSoundEnabled(on)`** does the same without a sound of its own. Turning sounds off stops whatever is playing, over 30 ms.
- **`onSoundChange(listener)`** calls `listener` whenever sounds are turned on or off.
- **`configureSound({ storageKey, volume, kit, key, scale, defaultOn })`** sets the `localStorage` key for the visitor's choice (default `"woodnote"`, or `null` to remember nothing), the overall volume from 0 to 1 (sounds already playing follow it), the [kit, key and scale](#kits-keys-and-scales), and whether sounds are on for a visitor who hasn't chosen yet (`defaultOn`, default `true`). Fields you leave out keep their current value.
- **`getSoundConfig()`** returns the settings in use.
- **`prepareSound(force)`** gets sound ready ahead of one that has to be on time: it builds the audio engine, and starts audio if the browser would let it yet. Call it at a quiet moment, or inside a press for a sound that comes after a wait, such as a reply from the network. `force` does it even with sounds off. `attachSounds` does this on every press, so most pages don't need it.
- **`isSoundUnlocked()`** tells whether the browser lets the page make sound: false until the visitor's first press on the page, true after.
- **`renderSound(name, options, seconds)`** renders a sound offline into an `AudioBuffer`, to measure it without a speaker. `seed` makes it render the same each time. `seconds` defaults to the whole sound: 4, or 11 for `landing`.
- **`defineSound(name, { room, play })`** makes a [sound of your own](#your-own-sounds) from woodnote's instruments and returns its name.
- **`hasSound(name)`** tells whether a sound by that name can be played: built in, or defined.
- **`createWoodnote(config)`** makes [another woodnote](#more-than-one-woodnote-on-a-page), with settings and sounds of its own.
- **`exportSound(name, options)`** renders a sound as a [WAV file](#audio-files), in the kit, key and scale in use, and returns its bytes. `step` picks the note, `sampleRate` defaults to 48000, `bitDepth` is 16 (default, dithered), 24, or 32 for floating point, `gain` multiplies every sample, and `seed`, a number, fixes every random choice so it exports the same each time. In Node, `renderSound` and `exportSound` need a Web Audio implementation: install node-web-audio-api, and first set `globalThis.OfflineAudioContext = (await import("node-web-audio-api")).OfflineAudioContext`. Without one they reject and say so.
- **`encodeWav(audio, { bitDepth, gain })`** writes any `AudioBuffer`, such as one from `renderSound`, as a WAV file.
- **`cueFor(element)`** returns the sound `attachSounds` would play for an element, or `null`.
- **`slideStep(input)`** returns where a range input's value sits in its range, from 0 to 10: the `step` `attachSounds` plays `slide` with. For a slider of your own, `playSound("slide", { step })` does the same.

## Performance

| You import                                  | Adds, minified and gzipped |
| ------------------------------------------- | -------------------------- |
| `playSound`                                 | 8.7 kB                     |
| `attachSounds` and `bindSoundToggle`        | 11.2 kB                    |
| `useSoundCues` and `<SoundToggle />`        | 11.8 kB                    |
| Everything                                  | 12.3 kB                    |

In Chrome on a laptop with an AMD Ryzen 7 6800H, `playSound` holds the main thread for 0.57 ms, the median across sounds, and 3.6 ms with the processor slowed four times, as Lighthouse does to stand in for a mid-range phone. The longest, `landing`, takes 5.5 ms and 40 ms. The sound itself is made on the browser's audio thread: while someone taps ten times a second, that takes about 10% of one core of the same laptop. After 30 seconds with nothing played, woodnote suspends its audio, and it costs nothing until the next sound.

`npm run size` and `npm run perf` measure these again; CI fails if a bundle grows past its budget.

## Browsers

Every push is tested in Chrome, Firefox and WebKit, Safari's engine, with [Playwright](https://playwright.dev): real presses on a real page, and in Chrome the browser's own autoplay rules, with the sound measured as it plays. Where there is no Web Audio, such as on the server, woodnote does nothing and throws nothing.

The types work in TypeScript 5.0 and later, with `"moduleResolution"` set to `bundler`, `node16`, `nodenext` or the older `node`.

## Versioning

woodnote follows [semantic versioning](https://semver.org) from 1.0.0. Anything that could break a page waits for a major version, and that includes a sound changing its name or changing enough that a page sounds noticeably different. [The changelog](CHANGELOG.md) lists every release.

## License

MIT
