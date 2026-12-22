# woodnote

Interface sounds made with the Web Audio API: wooden taps, marimba and music-box notes, all in one key. There are no audio files to load and no dependencies. It is about 10 kB gzipped.

Every tuned sound except `error` comes from D major pentatonic, so any two of them, together or one after the other, sound right. Sounds drift a little each time they play, so one heard twenty times is never quite the same twice.

**[Hear every sound](https://vpn-cli.github.io/woodnote/)**

## Install

```sh
npm i woodnote
```

## Quick start

```js
import { attachSounds, playSound } from "woodnote";

// Every button, link, tab, switch and checkbox on the page now makes a fitting sound.
attachSounds();

// Play one yourself for things that aren't presses.
form.addEventListener("submit", () => playSound("success"));
```

Sounds are on until the visitor turns them off, and that choice is remembered in `localStorage`. Browsers usually allow sound only after the first press on a page, so nothing plays before that.

### React

```jsx
import { useSoundCues, useSoundEnabled } from "woodnote/react";

function App() {
  useSoundCues();
  const [on, toggle] = useSoundEnabled();
  return (
    <button role="switch" aria-checked={on} onClick={toggle}>
      Sound
    </button>
  );
}
```

`useSoundCues()` listens to the whole page while the component is mounted. Pass a ref to listen only inside one element: `useSoundCues(ref)`.

In Next.js, call the hooks from a client component (one marked `"use client"`), such as a provider in your root layout. On the server, playing and listening do nothing, and `useSoundEnabled` renders sounds as on.

## How presses are heard

`attachSounds()` picks each sound from what the control already tells screen readers, so most pages need no sound code at all.

| The control                                         | The sound                                                    |
| --------------------------------------------------- | ------------------------------------------------------------ |
| A button or link                                    | `tap`                                                        |
| A tab, radio or option (`role="tab"` and so on)     | `select`, with a note set by its place in the group          |
| The tab or option already chosen                    | `tap`                                                        |
| `role="switch"`                                     | `select` when it turns on, `deselect` when it turns off      |
| `aria-pressed` buttons side by side                 | act as one choice, like tabs                                 |
| A single `aria-pressed` button                      | acts as a switch                                             |
| `<summary>` or `aria-expanded`                      | `expand` or `collapse`                                       |
| `<input type="radio">`, `<input type="checkbox">`   | heard when they change, by click or arrow key                |
| Disabled (`disabled` or `aria-disabled="true"`)     | nothing                                                      |

Each sound comes from the side of the screen the press was on. Keyboard presses (Enter and Space) are heard too.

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

| Name                         | What it is                                                              |
| ---------------------------- | ----------------------------------------------------------------------- |
| `tap`                        | A soft wooden tick, for any press                                       |
| `select`                     | A mallet note that climbs with `step`, for one option of several        |
| `deselect`                   | A lower, shorter note                                                   |
| `expand`, `collapse`         | Air rising into a note, air falling into a lower one                    |
| `open`, `close`              | Something lifting off the page and settling back                        |
| `next`, `prev`               | Air moving right or left, then a note                                   |
| `play`, `pause`              | Two notes rising, two notes falling                                     |
| `page-out`                   | Leaving a page: air rising over a low chord                             |
| `page-in`                    | Arriving on a page: two tines, a different pair for each `step`         |
| `theme-dark`, `theme-light`  | A lamp's pull cord, then notes falling or rising as the light changes   |
| `sound-on`, `sound-off`      | Three tines rising, two notes falling                                   |
| `success`                    | Two tines rising                                                        |
| `copy`                       | A click and two high tines                                              |
| `notice`                     | A single note                                                           |
| `error`                      | Two notes falling, outside the key on purpose                           |
| `grab`, `drop`               | A quick swish up, a soft low thud                                       |
| `key`                        | A key press                                                             |
| `key-miss`                   | A duller, lower key, for a wrong letter                                 |
| `key-space`, `key-back`      | The space bar, and a light click for backspace                          |
| `complete`                   | Three notes rising and a tine                                           |
| `record`                     | Four notes rising and three tines                                       |
| `added`                      | A marimba run that lands at 0.65s, for something flying into a list     |
| `landing`                    | A slow marimba phrase over a deep bass, about five seconds long         |

## API

```ts
import {
  playSound, // (name, { x?, step?, force? }) => void
  attachSounds, // (root?: Document | Element) => () => void
  toggleSound, // () => boolean
  isSoundEnabled, // () => boolean
  setSoundEnabled, // (on: boolean) => void
  onSoundChange, // (listener: (on: boolean) => void) => () => void
  configureSound, // ({ storageKey?, volume? }) => void
  primeSound, // (force?: boolean) => void
  prepareSound, // () => void
  playOnArrival, // (name, waitMs) => void
  isSoundLive, // () => boolean
  renderSound, // (name, options?, seconds?) => Promise<AudioBuffer>
  cueFor, // (element) => { name, step? } | null
  SOUND_NAMES,
} from "woodnote";
```

- **`playSound(name, options)`** plays a sound. `x` is where it happened across the screen, from 0 (left) to 1 (right). `step` is its place in a row, which picks the note for `select` and `page-in`. `force` plays it even with sounds off, for something the visitor asked to hear.
- **`attachSounds(root)`** listens for presses under `root` (the whole document by default) and returns a function that stops listening.
- **`toggleSound()`** turns sounds on or off, remembers the choice and returns it. It plays `sound-on`, or plays `sound-off` before going quiet.
- **`setSoundEnabled(on)`** does the same without a sound.
- **`onSoundChange(listener)`** calls `listener` whenever sounds are turned on or off.
- **`configureSound({ storageKey, volume })`** sets the `localStorage` key for the visitor's choice (default `"woodnote"`, or `null` to remember nothing) and the overall volume from 0 to 1.
- **`primeSound()`** wakes audio from inside a gesture. `attachSounds` does this for you.
- **`prepareSound()`** builds the audio engine ahead of a sound that has to be on time, at a moment when nothing else is happening.
- **`playOnArrival(name, waitMs)`** plays a sound as the page loads. A browser won't play it before the visitor has pressed something, so it waits up to `waitMs` for that first press and plays then.
- **`renderSound(name, options, seconds)`** renders a sound offline into an `AudioBuffer`, to measure it without a speaker.
- **`cueFor(element)`** returns the sound `attachSounds` would play for an element, or `null`.

## License

MIT
