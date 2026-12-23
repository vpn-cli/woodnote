# How woodnote works

The parts of woodnote that took the most finding out, for anyone changing it or curious why it does what it does. File names are under `src/`.

## A sound is a few audio nodes, built fresh each time

There are no audio files. Each sound is a short recipe (`sounds.ts`) that calls instruments (`synth.ts`, `kits.ts`): a mallet is an oscillator or two under a fast envelope, `air` is a burst of noise through a band-pass filter, a marimba note is a pure fundamental held by a long envelope, an overtone two octaves up that fades first, and a tick of air for the mallet. A recipe builds its nodes, schedules every change on the audio clock, and lets go. A tap is 7 nodes; `landing`, the longest, is 123.

Every sound of a woodnote plays into one engine: a dry path and a send to a room (a convolver with a stereo impulse of filtered noise that darkens as it fades), both into a limiter and a master gain. The impulse and the noise buffers are made once per audio context and kept.

Recipes call `drift(amount)` and the instruments vary themselves a little, so no sound is the same twice. `renderSound` and `exportSound` take a `seed`, which replaces the random source with a seeded one for the length of the render, so a test or an export gets the same samples each time.

## One key for everything

`tuning.ts` holds the key and scale. `note(n)` is the nth note of a pentatonic scale above the key's root, and the root moves to within half an octave of D, so `A` and `C` sit about where `D` does instead of an octave apart. Any two pentatonic notes sound fine together, which is why sounds that overlap, a `select` under a `tap`, never clash. `error` is the exception on purpose: `offKey()` gives notes just outside the scale.

A woodnote of your own can be in another key than the page's. Rather than pass a key through every instrument call, `inTuning(tuning, make)` sets the tuning for as long as one recipe runs, and puts the old one back after. Recipes run synchronously, so nothing else can run in between.

## Which sound a press makes

`cues.ts` reads what a control tells assistive technology. A button or link is a `tap`. A tab, radio or option is a `select`, with its note set by its place in its group, so moving along a row of tabs climbs a scale. `role="switch"` and `role="checkbox"` play `select` turning on and `deselect` turning off. `aria-expanded` and `<summary>` are `expand` or `collapse`. A row of `aria-pressed` buttons acts as one choice. A disabled control is silent. `data-sound` names a sound outright, and `data-sound="none"` or `"custom"` silences everything inside.

Because the sound comes from the same attributes a screen reader announces, the two agree, and a page that is accessible already sounds right without any sound code.

`attach.ts` listens at the root with delegated listeners, so it hears controls rendered later too. It finds the control from `event.composedPath()` rather than `event.target`, which stops at the custom element holding a shadow root, so controls inside open shadow roots are heard, and a custom element's `data-sound` names the sound of the control inside it. A checkbox inside a shadow root is heard on its click, since its `change` event never leaves the shadow root. Elements are recognised by their tag, not `instanceof`, so an iframe's controls are heard when its document is attached. Enter and Space on a control drawn with a role, such as `<div role="switch">`, are heard on the key, since such a control gets no click the page can trust; a native button's Enter arrives as its own click. Native checkboxes, radios and `<select>` are heard on their `change` event, not the click, so a change made from the keyboard is heard too. A range input is heard once for each tenth of its range it moves through. On a touch screen a press is heard on the click the touch turns into, so a finger that lands on a link to scroll makes no sound.

## Browsers hold audio until the first press

A page can't make sound until the visitor has pressed something. Until then a browser keeps a new `AudioContext` suspended, and its clock stands still. Anything scheduled on that clock waits in line, and on the first press it all plays at once, late and on top of the press's own sound.

So `playWhenLive` (in `woodnote.ts`) never schedules on a held context, nor on one woodnote is in the middle of suspending, which still says it is running. If the context is running, the sound plays now. If not, it listens for the context's `statechange` for up to `waitMs` (500 ms by default), plays when the context starts, and otherwise drops the sound. A hover before the first press is lost, which is right; a sound for the page arriving can pass a longer `waitMs` and play with the first press. The repeat check (the same sound at the same step twice within 40 ms, 12 ms for key sounds, is one press heard twice) uses the wall clock for the same reason: the audio clock doesn't move while the browser holds audio.

`wake()` in `page.ts` asks the context to resume only once `navigator.userActivation.hasBeenActive` says the browser would allow it, because asking earlier does nothing but print a warning in the console.

## The limiter that starts pressed down

The limiter stops a burst of quick presses from getting loud. But a new `DynamicsCompressorNode` in Chrome starts fully compressed and lets go over its release time, so the first sound on a page, or the first after a kit changes, came out 5 to 12 dB quieter than the rest. For its first 100 ms the limiter is given a 1 second attack and a 1 ms release (`buildEngine` in `synth.ts`): it is slow to press down and quick to let go, so nothing in that window is held under it. After that it works as usual.

## Resting and waking

A running audio context keeps the sound card awake playing silence for as long as the page is open, which costs battery. After 30 seconds with nothing played, woodnote suspends it. The next sound resumes it, but resuming takes time: about 30 ms in Chrome and 150 ms in Firefox, enough to make a press sound late. So when the mouse moves, focus moves or a finger lands, rested audio starts waking before the press arrives, if that woodnote's sound is on. Rested audio counts as unlocked in `isSoundUnlocked()`, since the browser would still let it play, and so does a page the visitor has pressed, even with sound off and no audio made yet.

## Stopping

`stopSounds()`, turning sound off and changing kit retire the engine (`retire` in `synth.ts`). The master fades out over 30 ms, every source the engine started is stopped at the end of the fade, including notes scheduled for later in a long sound, and the next sound builds a fresh engine. `stopSounds()` and turning sound off also call off sounds still waiting for audio to start, which would otherwise play on the first press. Without stopping them, a stopped `landing` kept dozens of oscillators running unheard until their time.

A retired engine also empties its convolver. A convolver keeps its impulse prepared for convolution, megabytes that live outside the JavaScript heap, so the garbage collector doesn't count them and isn't in a hurry. A page that stopped sounds 1,500 times in a row crashed Chrome's tab before this.

## Many woodnotes, many copies, one page

`createWoodnote` makes a woodnote with its own settings and sounds, and the functions the package exports are those of one made when it loads (`main.ts`). Some things have to be one per page however many woodnotes there are, and however many copies of the package a bundle ends up with: the audio context, whether audio is resting, and who listens where. They live on `globalThis` under `Symbol.for("woodnote.page")` (`page.ts`), along with the sounds made with `defineSound`, so a sound defined through one copy plays through another. Each field is filled in only if it is missing, so an older and a newer copy of woodnote on one page share what they both know.

A press inside a widget's `attachSounds` is also inside the page's. To hear it once, each `attachSounds` records its root in a page-wide `WeakMap`, and on each event walks `event.composedPath()` from the target outwards: the first element with a listener decides, and of several listeners there, the latest. Every other listener stays quiet.

Settings that share a `localStorage` key follow each other: across tabs through the `storage` event, and within the page through a `woodnote:choice` event on `window`, since a page doesn't get `storage` events for its own writes.

## Testing it

Unit tests run in Node with jsdom for the DOM, including type tests that check a mistyped sound name fails to compile. The browser tests open a real page in Playwright, press real controls, and listen: every connection to the speakers is also made to an analyser, so a test can say whether a sound was heard and how loud, not only that a function was called. `npm test` runs both, the browser tests in Chrome; `npm run test:browser -- firefox` or `-- webkit` runs the browser tests in another. One Chrome test runs without the flag that lets audio start without a press, so it meets the autoplay rules a visitor's browser has; the others use the flag, so a test shows what woodnote did rather than whether a headless browser counted a click. CI runs them in all three, with a PulseAudio null sink standing in for a sound card on the Linux runners.

`npm run review` serves a page that plays every sound in every kit and measures them: loudness, peak, length, how late each starts, clicks, and which pairs sound most alike. `npm run report` prints the same as Markdown. `npm run size` and `npm run perf` measure what woodnote adds to a page and what a sound costs it.
