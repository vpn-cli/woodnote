import { useState } from "react";
import { playSound } from "woodnote";
import { SoundToggle, useSoundCues } from "woodnote/react";

const TABS = ["Profile", "Notifications", "Privacy"];

export function App() {
  // Every press on the page now makes a fitting sound, picked from each control's role and state.
  useSoundCues();
  const [tab, setTab] = useState(0);
  const [saved, setSaved] = useState(false);

  return (
    <main>
      <header>
        <h1>Settings</h1>
        <SoundToggle className="switch" />
      </header>

      {/* Tabs: each plays a note set by its place in the row. */}
      <div role="tablist" aria-label="Sections">
        {TABS.map((name, i) => (
          <button key={name} role="tab" aria-selected={tab === i} onClick={() => setTab(i)}>
            {name}
          </button>
        ))}
      </div>

      <section>
        {/* A switch: one sound turning on, another turning off. */}
        <label>
          <input type="checkbox" role="switch" defaultChecked /> Email me about replies
        </label>

        {/* A disclosure: expand and collapse. */}
        <details>
          <summary>Advanced</summary>
          <p>Nothing here yet.</p>
        </details>

        {/* A sound of your own choosing, for something that isn't a press. */}
        <button
          data-sound="custom"
          onClick={() => {
            setSaved(true);
            playSound("success");
          }}
        >
          Save
        </button>
        {saved && <p role="status">Saved.</p>}

        <button disabled>Delete account (silent: disabled)</button>
      </section>
    </main>
  );
}
