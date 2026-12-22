# Changelog

woodnote follows [semantic versioning](https://semver.org) from 1.0.0 on: a minor version adds things and a patch fixes them, and anything that could break a page that uses woodnote waits for the next major version. What counts as breaking includes a sound changing its name, and a sound changing enough that a page sounds noticeably different. Small changes to how a sound is voiced can come in a minor version, and are listed here.

## 1.0.0

### Breaking

- The names deprecated in 0.8.0 are gone: use `prepareSound` for `primeSound`, `isSoundUnlocked` for `isSoundLive`, and `playSound(name, { waitMs })` for `playOnArrival(name, waitMs)`.

### Added

- Tests in Firefox and WebKit as well as Chrome, on every push.
- `npm run review`, a page that plays and measures every sound in every kit, and `npm run report`, `npm run size` and `npm run perf`. CI fails if a bundle grows past its budget.
- `createWoodnote(config)` makes a woodnote with its own kit, key, scale, volume, storage key and sounds, for a widget or a part of a page that should sound different. The functions woodnote exports are the page's own woodnote.
- `attachSounds`, `bindSoundToggle` and `exportSound` take `{ woodnote }`. In React, `<WoodnoteProvider value={woodnote}>` gives one to `useSoundCues`, `useSoundCuesRef`, `useSoundEnabled` and `<SoundToggle />`, and `useWoodnote()` returns the one in use.
- `hasSound(name)` tells whether a sound can be played.

### Changed

- Where several `attachSounds` listen around a press, only the one nearest to it plays, so each press is heard once.
- Every woodnote on a page plays through one audio context, even woodnotes from two copies of the package in one bundle.
- Woodnotes that remember the visitor's choice under the same storage key follow each other at once on the page, as they already did across tabs.

### Fixed

- `stopSounds()`, turning sound off and changing kit now end notes scheduled for later, rather than leaving them running unheard until their time.
- Only `key`, `key-miss`, `key-space` and `key-back` get the shorter repeat window for fast typing, not every sound whose name starts with "key".
- A stopped engine lets go of its reverb at once. Each `stopSounds()` or kit change left megabytes outside the JavaScript heap for the garbage collector, and a page that stopped sounds about 1,500 times in a row crashed Chrome's tab.
- After 30 quiet seconds, audio starts waking as the mouse moves, focus moves or a finger lands, so the next press isn't heard late.
- A sound waiting for audio to start plays once the audio clock moves. WebKit reports audio as running a moment before its clock starts, and could lose a sound scheduled in that moment.

## 0.8.0 (2026-12-23)

0.6.2 and 0.7.0 were tagged on GitHub but not published to npm on their own; their changes reached npm in 0.8.0.

### Added

- `CustomSounds`: name your own sounds by declaration merging, and `playSound("coin")` and `data-sound="coin"` in JSX are checked like the built-in names.
- `useSoundCuesRef()`, and `useSoundCues(ref)` follows its ref's element as it comes and goes.
- `volume` for one sound, `playSound(name, { volume })`, and `stopSounds()`.
- `prepareSound` and `isSoundUnlocked`, clearer names for `primeSound` and `isSoundLive`; `playSound(name, { waitMs })` does what `playOnArrival` did. The old names were deprecated.
- `seed` for `renderSound` and `exportSound`, and `--seed` for `woodnote export`, so a sound renders the same each time.
- A checkbox input with `role="switch"` is heard once, and `role="checkbox"`, `role="menuitem"`, `role="menuitemcheckbox"` and `role="menuitemradio"` are heard.

## 0.7.0 (2026-12-23, not published on its own)

- `configureSound({ defaultOn: false })` starts sounds off until the visitor turns them on.
- The visitor's choice follows other open tabs of the site.
- Arrow keys that move the choice in a tab list, radio group or list box are heard, and so is a `<select>`.
- Audio is suspended after 30 seconds with nothing to play, and the next sound wakes it.

## 0.6.2 (2026-12-23, not published on its own)

- A scroll on a touch screen no longer plays a tap; a tap is heard when the finger lifts.
- Turning sound off stops what is already playing.
- Sounds asked for before the visitor's first press no longer pile up and play all at once on it.
- `woodnote/react` is marked `"use client"` on its first line, where React Server Components look for it.

## 0.6.1 (2026-12-22)

- The first sound through a new audio engine, on the first press or after a kit change, is as loud as the ones after it. Chrome's limiter used to hold it 5 to 12 dB down.

## 0.6.0 (2026-12-22)

- `exportSound` and `encodeWav` write sounds as WAV files, in a browser or in Node.
- `woodnote export`, a command that writes every sound as a WAV file, with `--kit`, `--key`, `--scale`, `--rate`, `--bits`, `--normalize` and `--import`.

## 0.5.0 (2026-12-22)

- `defineSound(name, { room, play })` makes sounds of your own from woodnote's instruments, in the key, scale and kit in use.

## 0.4.0 (2026-12-22)

- `<SoundToggle />` and `SoundIcon` in `woodnote/react`, and `bindSoundToggle(button)` for any page.

## 0.3.0 (2026-12-22)

- Eight new sounds: `send`, `receive`, `warning`, `delete`, `undo`, `like`, `slide` and `hover`.
- Sliders are heard as they move; hover sounds when asked for with `attachSounds(root, { hover: true })`.

## 0.2.0 (2026-12-22)

- Kits (`wood`, `glass`, `felt`, `chip`), keys and scales, with `configureSound({ kit, key, scale })`. The defaults sound as 0.1 did.

## 0.1.1 (2026-12-22)

- The first release published through GitHub Actions, with no changes to the package.

## 0.1.0 (2026-12-22)

- The first release: interface sounds made with the Web Audio API, `attachSounds`, `playSound`, the on-or-off setting, and the React hooks `useSoundCues` and `useSoundEnabled`.
