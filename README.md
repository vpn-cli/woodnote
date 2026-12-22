# woodnote

Interface sounds made with the Web Audio API: wooden taps, marimba and music-box notes, all in one key. There are no audio files to load and no dependencies. Minified and gzipped, `playSound` alone adds about 7 kB to a page, `attachSounds` with a sound switch 9 kB, and everything 10.5 kB; a bundler leaves out the React parts and the file export unless you use them.

Every tuned sound except `error` comes from one pentatonic scale, D major unless you pick another, so any two of them, together or one after the other, sound right. Four kits change the instruments without changing the tune, and [sounds of your own](#your-own-sounds) are made from the same instruments. For apps, games and video, the sounds [come as WAV files](#audio-files) too. Sounds drift a little each time they play, so one heard twenty times is never quite the same twice.

**[Hear every sound](https://vpn-cli.github.io/woodnote/)**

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

Sounds are on until the visitor turns them off, and that choice is remembered in `localStorage`, and followed at once by every other open tab of the site. To start with them off, so only a visitor who turns them on hears anything, call `configureSound({ defaultOn: false })`; a choice the visitor has already made is kept either way. Browsers usually allow sound only after the first press on a page, so nothing plays before that. A sound asked for before then is dropped rather than played late with that press; for one that should wait, such as a sound for the page arriving, give it longer: `playSound("landing", { waitMs: 8000 })`. After 30 seconds with nothing to play, woodnote suspends its audio so the sound card can rest, and the next sound wakes it.

### Without a bundler

```html
<script type="module">
  import { attachSounds } from "https://cdn.jsdelivr.net/npm/woodnote@0.8/+esm";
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

In Next.js and other React Server Components setups, `<SoundToggle />` can go straight into a server component, such as your root layout. The hooks, like any hooks, need a client component (one marked `"use client"`), such as a provider in that layout. On the server, playing and listening do nothing, and `useSoundEnabled` renders sounds as on, or as off with `defaultOn: false`. For that, call `configureSound` in a module the server loads too, such as the top of that provider's file.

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

Each sound comes from the side of the screen the press was on. Keyboard presses (Enter and Space) are heard too. On a touch screen a press is heard when the finger lifts, so a finger that lands on a link to scroll the page makes no sound.

Hover sounds are off unless you ask for them, since a page with many controls makes a lot of them:

```js
attachSounds(document, { hover: true });
```

Then a faint `hover` plays as the mouse moves onto anything that would make a sound when pressed, once per control. It is heard only after the visitor's first press, because a browser won't start audio for a hover. Touch screens never hover.

To choose the sound yourself, use data attributes:

```html
<button data-sound="copy">Copy link</button>
<button data-sound="select" data-sound-step="3">Fourth note</button>

<!-- Silent, along with everything inside it: -->
<div data-sound="none">...</div>

<!-- Same, for a control that plays its own sound in code: -->
<button data-sound="custom">...</button>
```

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
  attachSounds, // (root?: Document | Element | null, { hover? }) => () => void
  bindSoundToggle, // (button, { onChange? }) => () => void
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
  exportSound, // (name, { step?, sampleRate?, bitDepth?, gain?, seed? }) => Promise<Uint8Array>
  encodeWav, // (audio, { bitDepth?, gain?, seed? }) => Uint8Array
  cueFor, // (element) => { name, step? } | null
  slideStep, // (input) => number
  SOUND_NAMES,
  KIT_NAMES,
  KEY_NAMES,
  SCALE_NAMES,
} from "woodnote";
```

- **`playSound(name, options)`** plays a sound. `x` is where it happened across the screen, from 0 (left) to 1 (right). `step` is its place in a row, which picks the note for `select` and `page-in`. `force` plays it even with sounds off, for something the visitor asked to hear. `volume`, from 0 to 1, plays it quieter than usual. `waitMs` is how long it may wait for the visitor's first press while the browser is holding audio (default 500); a sound for the page arriving can wait longer, and plays with that press.
- **`stopSounds()`** stops every sound that is playing, over 30 ms. Sounds played after it are heard as usual.
- **`attachSounds(root, options)`** listens for presses, changes and slider moves under `root` (the whole document by default) and returns a function that stops listening. `{ hover: true }` adds [hover sounds](#how-presses-are-heard).
- **`bindSoundToggle(button, { onChange })`** makes a button the sound switch: `role="switch"`, an `aria-checked` that follows the setting, and `toggleSound()` on press. `attachSounds` leaves it alone, so a press is heard once. Returns a function that unbinds it.
- **`toggleSound()`** turns sounds on or off, remembers the choice and returns it. It plays `sound-on`, or stops whatever is playing and plays `sound-off`.
- **`setSoundEnabled(on)`** does the same without a sound of its own. Turning sounds off stops whatever is playing, over 30 ms.
- **`onSoundChange(listener)`** calls `listener` whenever sounds are turned on or off.
- **`configureSound({ storageKey, volume, kit, key, scale, defaultOn })`** sets the `localStorage` key for the visitor's choice (default `"woodnote"`, or `null` to remember nothing), the overall volume from 0 to 1 (sounds already playing follow it), the [kit, key and scale](#kits-keys-and-scales), and whether sounds are on for a visitor who hasn't chosen yet (`defaultOn`, default `true`). Fields you leave out keep their current value.
- **`getSoundConfig()`** returns the settings in use.
- **`prepareSound(force)`** gets sound ready ahead of one that has to be on time: it builds the audio engine, and starts audio if the browser would let it yet. Call it at a quiet moment, or inside a press for a sound that comes after a wait, such as a reply from the network. `force` does it even with sounds off. `attachSounds` does this on every press, so most pages don't need it.
- **`isSoundUnlocked()`** tells whether the browser lets the page make sound: false until the visitor's first press on the page, true after.
- **`renderSound(name, options, seconds)`** renders a sound offline into an `AudioBuffer`, to measure it without a speaker. `seed` makes it render the same each time.
- **`defineSound(name, { room, play })`** makes a [sound of your own](#your-own-sounds) from woodnote's instruments and returns its name.
- **`exportSound(name, options)`** renders a sound as a [WAV file](#audio-files), in the kit, key and scale in use, and returns its bytes. `step` picks the note, `sampleRate` defaults to 48000, `bitDepth` is 16 (default, dithered), 24, or 32 for floating point, `gain` multiplies every sample, and `seed`, a number, fixes every random choice so it exports the same each time. In Node it needs a Web Audio implementation such as node-web-audio-api.
- **`encodeWav(audio, { bitDepth, gain })`** writes any `AudioBuffer`, such as one from `renderSound`, as a WAV file.
- **`cueFor(element)`** returns the sound `attachSounds` would play for an element, or `null`.
- **`slideStep(input)`** returns where a range input's value sits in its range, from 0 to 10: the `step` `attachSounds` plays `slide` with. For a slider of your own, `playSound("slide", { step })` does the same.

Older names still work and will stay until 1.0: `primeSound` is `prepareSound`, `isSoundLive` is `isSoundUnlocked`, and `playOnArrival(name, waitMs)` is `playSound(name, { waitMs })`.

## License

MIT
