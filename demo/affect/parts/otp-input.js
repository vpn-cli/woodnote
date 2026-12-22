// otp-input, from affectUI (MIT, © 2026 Florian Höller), ported to plain HTML.
// One real input sits under the boxes, so typing, Backspace, paste and SMS autofill work natively; the boxes
// only draw what it holds. In React the page sets `status`; here data-code on .ui-otp is the right code, and a
// full code is checked against it: a short "verifying", then the "Verified" pill or the shake.

/** Longest code the boxes are drawn for – past that the cells get too small to read */
const MAX_LENGTH = 24;
/** How long the demo pretends to check the code, and how long "Verified" stays before the field resets */
const VERIFY_MS = 800;
const RESET_MS = 2800;

/** Full-width (１２３) and Arabic-Indic digits (٤٨٢) count as the digits they are */
const normalize = (text) =>
  text
    .normalize("NFKC")
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x660))
    .replace(/[\u06f0-\u06f9]/g, (d) => String(d.charCodeAt(0) - 0x6f0));

const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const pad = (n) => String(n).padStart(2, "0");
/** "0:24", "1:05:00", "3d 1h" */
const clock = (s) => {
  if (s >= 86400) return `${Math.floor(s / 86400)}d ${Math.floor((s % 86400) / 3600)}h`;
  if (s >= 3600) return `${Math.floor(s / 3600)}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
  return `${Math.floor(s / 60)}:${pad(s % 60)}`;
};

export function initOtpInput(root = document, play = () => {}) {
  for (const field of within(root, ".ui-otp")) {
    if (field.hasAttribute("data-otp-bound")) continue;
    field.setAttribute("data-otp-bound", "");
    bind(field, play);
  }
}

function within(root, selector) {
  const found = [...root.querySelectorAll(selector)];
  if (root.matches?.(selector)) found.unshift(root);
  return found;
}

function toggle(el, name, on) {
  if (!el) return;
  if (on) el.setAttribute(name, "");
  else el.removeAttribute(name);
}

function bind(field, play) {
  const slots = field.querySelector(".ui-otp__slots");
  const input = field.querySelector(".ui-otp__input");
  if (!slots || !input) return;
  const ring = field.querySelector(".ui-otp__ring");
  const caret = field.querySelector(".ui-otp__caret");
  const pill = field.querySelector(".ui-otp__pill");
  const pillInner = field.querySelector(".ui-otp__pill-inner");
  const boxes = [...slots.querySelectorAll(".ui-otp__box")].slice(0, MAX_LENGTH);
  const msg = field.querySelector(".ui-otp__msg");
  const msgText = field.querySelector(".ui-otp__msg-text");
  const resendRow = field.querySelector(".ui-otp__resend");
  const live = field.querySelector(".ui-otp__live");

  const length = boxes.length;
  const numeric = field.dataset.numeric !== "false";
  const clearOnError = field.dataset.clearOnError !== "false";
  const disabled = input.disabled;
  const errorMessage = msgText?.textContent.trim() || "That code didn't work";
  const successLabel = field.querySelector(".ui-otp__pill-text")?.textContent.trim() || "Verified";
  const resendIn = Math.max(0, Math.floor(Number(field.dataset.resendIn) || 0));

  /** Keeps allowed characters only – spaces and dashes of a pasted "482 913" fall away */
  const clean = (text) => {
    let out = "";
    for (const ch of normalize(String(text ?? ""))) {
      const c = numeric ? (/[0-9]/.test(ch) ? ch : "") : /[a-z0-9]/i.test(ch) ? ch.toUpperCase() : "";
      if (c && out.length < length) out += c;
    }
    return out;
  };
  const expected = clean(field.dataset.code ?? "");

  let code = clean(input.value);
  let idx = Math.min(code.length, length - 1);
  let focused = false;
  let errorShown = false;
  let clearing = false; // the wrong code fades out
  let locked = false; // no typing between the shake and the clearing
  let status = field.dataset.status || "idle";
  let left = resendIn;
  const timers = new Set();
  const later = (fn, ms) => {
    const t = window.setTimeout(() => {
      timers.delete(t);
      fn();
    }, ms);
    timers.add(t);
    return t;
  };

  const say = (text) => {
    if (live) live.textContent = text;
  };
  const active = () => Math.min(idx, code.length, length - 1);
  const busy = () => status === "verifying" || status === "success";
  const readOnly = () => busy() || locked || disabled;

  /* ---------- Drawing ---------- */

  // A character that changed pops in once; a pasted code arrives one box after another
  const drawChars = (before, next) => {
    const changed = [...next].map((c, i) => c !== before[i]);
    const first = changed.indexOf(true);
    const bulk = changed.filter(Boolean).length > 1;
    boxes.forEach((box, i) => {
      const ch = next[i];
      const old = box.querySelector(".ui-otp__char");
      if (!ch) {
        old?.remove();
        box.removeAttribute("data-filled");
        return;
      }
      box.setAttribute("data-filled", "");
      if (old && !changed[i]) return;
      const span = document.createElement("span");
      span.className = "ui-otp__char";
      span.style.animationDelay = `${bulk ? (i - first) * 45 : 0}ms`;
      span.textContent = ch;
      if (old) old.replaceWith(span);
      else box.append(span);
    });
  };

  const placeRing = (box) => {
    ring.style.width = `${box.offsetWidth}px`;
    ring.style.height = `${box.offsetHeight}px`;
    ring.style.transform = `translate(${box.offsetLeft}px, ${box.offsetTop}px)`;
  };

  // The ring glides to the active box; the pill starts as wide as all the boxes and morphs down to its label
  const layout = () => {
    const box = boxes[active()];
    if (ring && box) {
      const first = !ring.dataset.ready;
      if (first) ring.style.transition = "none";
      placeRing(box);
      if (first) {
        ring.dataset.ready = "1";
        void ring.offsetWidth;
        ring.style.transition = "";
      }
    }
    if (pill && pillInner) {
      const w = status === "success" ? pillInner.offsetWidth : slots.offsetWidth;
      pill.style.width = `${w}px`;
      // A label wider than the boxes slides back inside the field instead of hanging over its edge
      let shift = 0;
      if (w > slots.offsetWidth) {
        const outer = field.getBoundingClientRect();
        const own = slots.getBoundingClientRect();
        const start = own.left + own.width / 2 - w / 2;
        shift = Math.min(Math.max(start, outer.left), outer.right - w) - start;
      }
      pill.style.marginLeft = shift ? `${shift}px` : "";
    }
  };

  // The real input selects the active character, so typing replaces it and Backspace removes it
  const syncSelection = () => {
    if (document.activeElement !== input) return;
    const i = active();
    if (i < code.length) input.setSelectionRange(i, i + 1);
    else input.setSelectionRange(i, i);
  };

  const render = () => {
    const showError = status === "error" && errorShown;
    // The ring shows where the next character goes: while focused, or mid-way through a code
    const showRing = !busy() && !disabled && (focused || (code.length > 0 && code.length < length));
    field.dataset.status = status;
    toggle(field, "data-error", showError);
    toggle(slots, "data-clearing", clearing);
    toggle(ring, "data-show", showRing);
    toggle(caret, "data-show", focused && !code[active()] && !readOnly());
    input.readOnly = busy() || locked;
    if (showError) {
      input.setAttribute("aria-invalid", "true");
      if (msgText?.id) input.setAttribute("aria-describedby", msgText.id);
    } else {
      input.removeAttribute("aria-invalid");
      input.removeAttribute("aria-describedby");
    }
    toggle(msg, "data-show", showError);
    toggle(resendRow, "data-hidden", status === "success");
    const resendBtn = resendRow?.querySelector(".ui-otp__resend-btn");
    if (resendBtn) resendBtn.disabled = disabled || busy();
    layout();
    syncSelection();
  };

  /* ---------- Status: what the page would set in React ---------- */

  const setStatus = (next) => {
    const before = status;
    status = next;
    if (next === before) return render();
    if (next === "verifying") say("Verifying code");
    if (next === "success") {
      say(successLabel);
      play("complete");
      // The demo starts over, so the wrong code can be heard too
      later(() => {
        setStatus("idle");
        commit("", 0, false);
      }, RESET_MS);
    }
    if (next !== "error") {
      errorShown = false;
      return render();
    }
    errorShown = true;
    say(errorMessage);
    play("error");
    // A calm shake, then the wrong code fades out so the next try starts fresh
    if (!reduced()) {
      slots.animate(
        [{ transform: "none" }, { transform: "translateX(-6px)" }, { transform: "translateX(5px)" }, { transform: "translateX(-3px)" }, { transform: "translateX(2px)" }, { transform: "none" }],
        { duration: 420, easing: "ease-out" }
      );
    }
    if (clearOnError) {
      locked = true;
      later(() => {
        clearing = true;
        render();
      }, 700);
      later(() => {
        clearing = false;
        locked = false;
        commit("", 0, false);
      }, 980);
    }
    render();
  };

  const complete = (value) => {
    field.dispatchEvent(new CustomEvent("complete", { detail: value, bubbles: true }));
    if (!expected) return;
    setStatus("verifying");
    later(() => setStatus(value === expected ? "success" : "error"), VERIFY_MS);
  };

  const commit = (next, nextIdx, user = true) => {
    const before = code;
    if (next !== code) {
      drawChars(code, next);
      code = next;
    }
    if (input.value !== code) input.value = code;
    idx = Math.max(0, Math.min(nextIdx, next.length, length - 1));
    if (user && errorShown && next.length) {
      // Retyping folds the error away
      errorShown = false;
      if (status === "error") status = "idle";
    }
    render();
    if (user && next.length === length && next !== before) complete(next);
  };

  /* ---------- Native input ---------- */

  input.addEventListener("input", (e) => {
    if (readOnly()) {
      input.value = code;
      return;
    }
    const raw = input.value;
    const caretRaw = input.selectionStart ?? raw.length;
    const next = clean(raw);
    // The caret counts the kept characters in front of it
    const at = clean(raw.slice(0, caretRaw)).length;
    const type = e.inputType || "";
    // A letter in a digits-only code is turned away, with a dull key
    const refused = type.startsWith("insert") && e.data != null && clean(e.data) === "";
    play(refused ? "key-miss" : next.length < code.length ? "key-back" : "key");
    if (next === code) {
      input.value = code;
      syncSelection();
      return;
    }
    commit(next, at);
  });

  input.addEventListener("paste", (e) => {
    e.preventDefault();
    if (readOnly()) return;
    const text = clean(e.clipboardData?.getData("text") ?? "");
    if (!text) return play("key-miss");
    // One paste, one key, however many boxes it fills
    play("key");
    // A whole code replaces everything; a part is written from the active box on
    if (text.length >= length) return commit(text.slice(0, length), length - 1);
    const a = active();
    const next = (code.slice(0, a) + text + code.slice(a + text.length)).slice(0, length);
    commit(next, a + text.length);
  });

  input.addEventListener("keydown", (e) => {
    const a = active();
    const last = Math.min(code.length, length - 1);
    const moves = { ArrowLeft: a - 1, ArrowRight: a + 1, Home: 0, End: last, ArrowUp: 0, ArrowDown: last };
    if (Object.hasOwn(moves, e.key) && !e.shiftKey && !e.metaKey) {
      e.preventDefault();
      idx = Math.max(0, Math.min(moves[e.key], last));
      render();
    }
  });

  input.addEventListener("focus", () => {
    focused = true;
    render();
    requestAnimationFrame(syncSelection);
  });
  input.addEventListener("blur", () => {
    focused = false;
    render();
  });

  // A tap or click picks the box under the pointer – never beyond the first empty one
  input.addEventListener("pointerup", (e) => {
    let i = boxes.findIndex((b) => e.clientX < b.getBoundingClientRect().right + 4);
    if (i < 0) i = length - 1;
    idx = Math.min(i, code.length, length - 1);
    render();
    requestAnimationFrame(syncSelection);
  });

  // A native caret move (long press, mouse drag) snaps back to a single box
  document.addEventListener("selectionchange", () => {
    if (document.activeElement !== input) return;
    const a = active();
    const want = a < code.length ? [a, a + 1] : [a, a];
    if (input.selectionStart !== want[0] || input.selectionEnd !== want[1]) syncSelection();
  });

  // Phones turning, containers resizing: ring and pill follow
  if (typeof ResizeObserver !== "undefined") {
    new ResizeObserver(() => {
      const box = boxes[active()];
      if (ring && box) placeRing(box);
      if (pill && status !== "success") pill.style.width = `${slots.offsetWidth}px`;
    }).observe(slots);
  }

  /* ---------- Resend countdown ---------- */

  const drawResend = () => {
    const old = resendRow?.querySelector(".ui-otp__swap");
    if (!old) return;
    if (left > 0) {
      if (old.classList.contains("ui-otp__wait")) {
        old.querySelector(".ui-otp__time").textContent = clock(left);
        return;
      }
      const wait = document.createElement("span");
      wait.className = "ui-otp__swap ui-otp__wait";
      const time = document.createElement("span");
      time.className = "ui-otp__time";
      time.textContent = clock(left);
      wait.append("Resend in\u00a0", time);
      old.replaceWith(wait);
      return;
    }
    if (old.classList.contains("ui-otp__resend-btn")) return;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "ui-otp__swap ui-otp__resend-btn";
    // woodnote plays `send` for it as it's pressed
    btn.dataset.sound = "send";
    btn.textContent = "Resend code";
    btn.disabled = disabled || busy();
    btn.addEventListener("click", resend);
    old.replaceWith(btn);
  };

  let ticking = 0;
  const countdown = () => {
    window.clearTimeout(ticking);
    if (left <= 0) {
      if (resendIn > 0) say("You can resend the code now");
      return;
    }
    ticking = window.setTimeout(() => {
      left -= 1;
      drawResend();
      countdown();
    }, 1000);
  };

  function resend() {
    left = resendIn;
    say("A new code is on its way");
    drawResend();
    countdown();
  }

  if (resendRow) {
    drawResend();
    countdown();
  }

  drawChars("", code);
  render();
}
