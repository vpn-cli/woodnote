// Measures a rendered sound: how loud, how long, how quickly it starts, how bright, whether it clicks,
// and a fingerprint (its spectrum and its shape in time) to tell which sounds are close to each other.
// Used by the review page and by scripts/report.mjs. Plain JavaScript, for any browser.

// A sixth of an octave each, so two notes a step of the scale apart land in different bands.
const BANDS = 46;
const LOW = 80;
const HIGH = 16000;
const FRAME = 2048;

/** An in-place radix-2 FFT of `re` and `im`, whose length is a power of two. */
function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let size = 2; size <= n; size <<= 1) {
    const step = (-2 * Math.PI) / size;
    for (let start = 0; start < n; start += size) {
      for (let k = 0; k < size / 2; k++) {
        const angle = step * k;
        const wr = Math.cos(angle);
        const wi = Math.sin(angle);
        const a = start + k;
        const b = a + size / 2;
        const tr = re[b] * wr - im[b] * wi;
        const ti = re[b] * wi + im[b] * wr;
        re[b] = re[a] - tr;
        im[b] = im[a] - ti;
        re[a] += tr;
        im[a] += ti;
      }
    }
  }
}

const db = (value) => 20 * Math.log10(Math.max(value, 1e-12));

/**
 * Measures `buffer`, an AudioBuffer from renderSound (which starts the sound `lead` seconds in).
 * Loudness is the RMS of the samples within 40 dB of the peak, as woodnote's own tests measure it.
 */
export function analyse(buffer, lead = 0.01) {
  const rate = buffer.sampleRate;
  const left = buffer.getChannelData(0);
  const right = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : left;
  const n = left.length;
  const mono = new Float32Array(n);
  let peak = 0;
  let broken = 0;
  for (let i = 0; i < n; i++) {
    if (!Number.isFinite(left[i]) || !Number.isFinite(right[i])) {
      broken++;
      continue;
    }
    mono[i] = (left[i] + right[i]) / 2;
    peak = Math.max(peak, Math.abs(left[i]), Math.abs(right[i]));
  }

  let sum = 0;
  let count = 0;
  let first = -1;
  let last = 0;
  let dc = 0;
  for (let i = 0; i < n; i++) {
    const level = Math.max(Math.abs(left[i]), Math.abs(right[i]));
    if (level > peak / 100) {
      sum += left[i] * left[i] + right[i] * right[i];
      count += 2;
      dc += mono[i];
      if (first < 0) first = i;
    }
    if (level > peak / 1000) last = i;
  }

  // Clicks: a jump far bigger than the sound around it makes, found in the second difference.
  let clicks = 0;
  const window = Math.round(rate * 0.005);
  let lastClick = -Infinity;
  const curve = new Float32Array(n);
  for (let i = 1; i < n - 1; i++) curve[i] = Math.abs(mono[i + 1] - 2 * mono[i] + mono[i - 1]);
  let around = 0;
  for (let i = 1; i < Math.min(n - 1, 2 * window); i++) around += curve[i] * curve[i];
  for (let i = window; i < n - window; i++) {
    const local = Math.sqrt((around - curve[i] * curve[i]) / (2 * window - 1));
    if (curve[i] > peak * 0.002 && curve[i] > 12 * local && i - lastClick > window) {
      clicks++;
      lastClick = i;
    }
    around += curve[i + window] * curve[i + window] - curve[i - window] * curve[i - window];
  }

  // The spectrum, in BANDS log-spaced bands, over the part that sounds, and its centre of brightness.
  const edges = Array.from({ length: BANDS + 1 }, (_, b) => LOW * Math.pow(HIGH / LOW, b / BANDS));
  const bands = new Float64Array(BANDS);
  let weighted = 0;
  let total = 0;
  const re = new Float64Array(FRAME);
  const im = new Float64Array(FRAME);
  const end = Math.min(n, last + 1);
  for (let start = Math.max(0, first); start + FRAME <= end || start === Math.max(0, first); start += FRAME / 2) {
    for (let i = 0; i < FRAME; i++) {
      const hann = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (FRAME - 1));
      re[i] = (mono[start + i] ?? 0) * hann;
      im[i] = 0;
    }
    fft(re, im);
    for (let k = 1; k < FRAME / 2; k++) {
      const hz = (k * rate) / FRAME;
      const power = re[k] * re[k] + im[k] * im[k];
      weighted += hz * power;
      total += power;
      if (hz < LOW || hz >= HIGH) continue;
      let b = 0;
      while (hz >= edges[b + 1]) b++;
      bands[b] += power;
    }
    if (start + FRAME > end) break;
  }
  const bandSum = bands.reduce((a, b) => a + b, 0) || 1;
  const spectrum = Array.from(bands, (power) => power / bandSum);

  // Its shape in time: the level of each 10 ms over the first two seconds, from its start.
  const hop = Math.round(rate * 0.01);
  const envelope = [];
  for (let f = 0; f < 200; f++) {
    let e = 0;
    const from = Math.max(0, first) + f * hop;
    for (let i = from; i < Math.min(n, from + hop); i++) e += mono[i] * mono[i];
    envelope.push(Math.sqrt(e / hop));
  }

  return {
    peakDb: db(peak),
    loudnessDb: 10 * Math.log10(Math.max(sum / Math.max(1, count), 1e-24)),
    onsetMs: first < 0 ? null : (first / rate - lead) * 1000,
    seconds: (last + 1) / rate - lead,
    dc: count ? dc / (count / 2) / (peak || 1) : 0,
    clicks,
    centroidHz: total ? weighted / total : 0,
    broken,
    spectrum,
    envelope,
  };
}

/** Cosine similarity of two lists of numbers. */
function cosine(a, b) {
  let ab = 0;
  let aa = 0;
  let bb = 0;
  for (let i = 0; i < a.length; i++) {
    ab += a[i] * b[i];
    aa += a[i] * a[i];
    bb += b[i] * b[i];
  }
  return aa && bb ? ab / Math.sqrt(aa * bb) : 0;
}

/**
 * How alike two measured sounds are, from 0 to 1: their spectra (on a log scale, as the ear hears
 * them) and their shapes in time, each compared by cosine, and multiplied.
 */
export function likeness(a, b) {
  const logSpectrum = (s) => s.map((p) => Math.max(0, 60 + 10 * Math.log10(p + 1e-12)));
  const logShape = (e) => {
    const top = Math.max(...e) || 1;
    return e.map((v) => Math.max(0, 60 + db(v / top)));
  };
  return cosine(logSpectrum(a.spectrum), logSpectrum(b.spectrum)) * cosine(logShape(a.envelope), logShape(b.envelope));
}
