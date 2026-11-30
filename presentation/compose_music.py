"""Original instrumental for the PressGo 60 s product video.

Synthesized from scratch with numpy only (no samples). Deterministic (fixed seed).
Key: D major, 105 BPM, 4/4.  Progression: Dmaj9 - F#m7 - Gmaj7 - Aadd9.
Run:  python -I compose_music.py   -> writes musique-pressgo.wav next to this file.
"""
import os
import wave
import numpy as np

SR = 44100
DUR = 60.0
N = int(SR * DUR)
BPM = 105.0
BEAT = 60.0 / BPM
BAR = 4 * BEAT                     # 2.2857 s ; 21 bars = 48.0 s exactly
rng = np.random.default_rng(20261130)

# Section boundaries (in bars)
INTRO_END = 1.25    # ~2.86 s
BUILD_END = 4.0     # ~9.14 s
BREAK_START = 18.5  # ~42.3 s
BREAK_END = 21.0    # 48.0 s
FINAL = 24.5        # 56.0 s

def bt(bar, beat=0.0):
    return bar * BAR + beat * BEAT

def mtof(m):
    return 440.0 * 2.0 ** ((m - 69) / 12.0)

def new_bus():
    return np.zeros((2, N))

def pan_gains(p):  # p in [-1, 1], equal power
    a = (p + 1) * np.pi / 4
    return np.cos(a), np.sin(a)

def add(bus, t0, sig, pan=0.0):
    s0 = int(round(t0 * SR))
    if s0 >= N:
        return
    if sig.ndim == 1:
        gl, gr = pan_gains(pan)
        sig = np.vstack([sig * gl, sig * gr])
    n = min(sig.shape[1], N - s0)
    if s0 < 0:
        sig = sig[:, -s0:]
        n = min(sig.shape[1], N)
        s0 = 0
    bus[:, s0:s0 + n] += sig[:, :n]

def adsr(dur, a, d, s, r):
    """Attack (raised-cosine), exp decay to s, sustain until dur, cosine release over r."""
    total = dur + r
    t = np.arange(int(total * SR)) / SR
    e = np.empty_like(t)
    att = t < a
    e[att] = 0.5 - 0.5 * np.cos(np.pi * t[att] / a)
    dec = ~att
    e[dec] = s + (1 - s) * np.exp(-(t[dec] - a) / max(d, 1e-4))
    lvl = s + (1 - s) * np.exp(-max(dur - a, 0) / max(d, 1e-4)) if dur > a else 0.5 - 0.5 * np.cos(np.pi * dur / a)
    rel = t >= dur
    tr = (t[rel] - dur) / r
    e[rel] = lvl * (0.5 + 0.5 * np.cos(np.pi * np.clip(tr, 0, 1)))
    return t, e

def fft_filter(x, lo=None, hi=None, slope=0.15):
    """Smooth band-limit in the frequency domain (log-sigmoid edges). x: 1D or 2D (last axis time)."""
    n = x.shape[-1]
    X = np.fft.rfft(x, axis=-1)
    f = np.fft.rfftfreq(n, 1 / SR)
    lf = np.log2(np.maximum(f, 1.0))
    g = np.ones_like(f)
    if lo:
        g *= 1 / (1 + np.exp(-(lf - np.log2(lo)) / slope))
    if hi:
        g *= 1 / (1 + np.exp((lf - np.log2(hi)) / slope))
    return np.fft.irfft(X * g, n=n, axis=-1)

# ---------------------------------------------------------------- instruments
def pad_note(m, dur, a=0.35, r=1.0, decay_tau=None):
    t, e = adsr(dur, a, 1.5, 0.85, r)
    if decay_tau:
        e = e * np.exp(-t / decay_tau)
    f = mtof(m)
    out = np.zeros((2, t.size))
    for ch, cents in ((0, -7.0), (1, 7.0)):
        for det in (cents, cents * 0.3):
            ff = f * 2 ** (det / 1200)
            ph = rng.uniform(0, 2 * np.pi)
            v = np.zeros_like(t)
            for k in range(1, 7):
                if ff * k > 3200:
                    break
                v += np.sin(2 * np.pi * ff * k * t + ph * k) / k ** 2.2
            # slow shimmer
            v *= 1 + 0.08 * np.sin(2 * np.pi * 0.23 * t + ph)
            out[ch] += v
    return out * e * 0.25

def pluck_note(m, dur, vel=1.0):
    t, e = adsr(dur, 0.004, 0.35, 0.25, 0.25)
    f = mtof(m)
    v = np.zeros_like(t)
    for k in range(1, 9):
        if f * k > 9000:
            break
        v += np.sin(2 * np.pi * f * k * t) / k * np.exp(-t * (1.5 + 4.0 * k))
    # soft FM bell layer for the "ding"
    v += 0.45 * np.sin(2 * np.pi * f * t + 1.2 * np.exp(-t / 0.15) * np.sin(2 * np.pi * 2 * f * t))
    return v * e * vel * 0.35

def bell_note(m, length=2.5, vel=1.0):
    t = np.arange(int(length * SR)) / SR
    f = mtof(m)
    att = np.minimum(t / 0.003, 1.0)
    rel = np.clip((length - t) / 0.3, 0, 1)
    v = np.sin(2 * np.pi * f * t + 1.4 * np.exp(-t / 0.35) * np.sin(2 * np.pi * f * t))
    v += 0.18 * np.sin(2 * np.pi * f * 3.98 * t) * np.exp(-t / 0.22)
    v += 0.10 * np.sin(2 * np.pi * f * 2.0 * t) * np.exp(-t / 0.6)
    return v * np.exp(-t / 0.9) * att * rel * vel * 0.3

def bass_note(m, dur, vel=1.0):
    t, e = adsr(dur, 0.01, 0.25, 0.7, 0.09)
    f = mtof(m)
    v = np.sin(2 * np.pi * f * t) + 0.28 * np.sin(4 * np.pi * f * t) * np.exp(-t / 0.3) + 0.08 * np.sin(6 * np.pi * f * t)
    v = np.tanh(1.4 * v) / np.tanh(1.4)
    return v * e * vel * 0.42

def kick(vel=1.0):
    L = 0.45
    t = np.arange(int(L * SR)) / SR
    freq = 47 + 75 * np.exp(-t / 0.035)
    ph = 2 * np.pi * np.cumsum(freq) / SR
    env = np.exp(-t / 0.18) * np.minimum(t / 0.002, 1) * np.clip((L - t) / 0.05, 0, 1)
    click = fft_filter(rng.standard_normal(t.size), 800, 3500) * np.exp(-t / 0.004) * 0.15
    return (np.sin(ph) * env + click) * vel * 0.8

def snare(vel=1.0):
    L = 0.35
    t = np.arange(int(L * SR)) / SR
    nz = fft_filter(rng.standard_normal(t.size), 900, 6000)
    nz /= np.max(np.abs(nz)) + 1e-9
    env = np.exp(-t / 0.075) * np.minimum(t / 0.0015, 1) * np.clip((L - t) / 0.05, 0, 1)
    body = np.sin(2 * np.pi * 190 * t) * np.exp(-t / 0.05)
    return (0.55 * nz + 0.5 * body) * env * vel * 0.45

def hat(vel=1.0, open_=False):
    L = 0.25 if open_ else 0.08
    t = np.arange(int(L * SR)) / SR
    nz = fft_filter(rng.standard_normal(t.size), 6500, 12500)
    nz /= np.max(np.abs(nz)) + 1e-9
    tau = 0.07 if open_ else 0.018
    env = np.exp(-t / tau) * np.minimum(t / 0.001, 1) * np.clip((L - t) / 0.02, 0, 1)
    return nz * env * vel * 0.16

def riser(length):
    t = np.arange(int(length * SR)) / SR
    nz = fft_filter(rng.standard_normal((2, t.size)), 1500, 7000)
    nz /= np.max(np.abs(nz)) + 1e-9
    env = (t / length) ** 2.5 * np.clip((length - t) / 0.03, 0, 1)
    return nz * env * 0.06

# ---------------------------------------------------------------- harmony
D, Fm, G, A, A7s, Dfin = "D", "F#m", "G", "A", "A7sus4", "Dfin"
VOICING = {
    D:   [50, 57, 61, 64, 66],        # Dmaj9 (D A C# E F#)
    Fm:  [49, 54, 57, 61, 64],        # F#m7 / C#
    G:   [50, 55, 59, 62, 66],        # Gmaj7 / D
    A:   [52, 57, 61, 64, 71],        # Aadd9 / E
    A7s: [50, 55, 57, 62, 64],        # A7sus4
    Dfin: [50, 57, 61, 64, 66, 69],   # Dmaj9 final
}
ROOT = {D: 38, Fm: 42, G: 43, A: 45, A7s: 45, Dfin: 38}
cycle = [D, Fm, G, A]
bar_chords = [cycle[b % 4] for b in range(24)]
bar_chords[23] = G    # G -> A7sus4 (half bar) -> D

def section_of(bar):
    if bar < INTRO_END: return "intro"
    if bar < BUILD_END: return "build"
    if bar < BREAK_START: return "groove"
    if bar < BREAK_END: return "break"
    if bar < FINAL: return "full"
    return "end"

# Melody (beat offset within 4-bar phrase, length in beats, midi)
MEL_A = [(0, .5, 78), (.5, .5, 81), (1, 1, 76), (2, .5, 74), (2.5, .5, 76), (3, 1, 81),
         (4, .5, 76), (4.5, .5, 78), (5, 1.5, 73), (7, .5, 76), (7.5, .5, 78),
         (8, .5, 79), (8.5, .5, 78), (9, 1, 74), (10, .5, 71), (10.5, .5, 74), (11, 1, 78),
         (12, 1, 76), (13, .5, 73), (13.5, .5, 76), (14, 2, 73)]
MEL_B = MEL_A[:16] + [(12, .5, 81), (12.5, .5, 80 - 1), (13, .5, 78), (13.5, .5, 76), (14, 1.5, 76), (15.5, .5, 73)]

# ---------------------------------------------------------------- render
pad, bass, mel, bells, arp, drums, fx = (new_bus() for _ in range(7))
kick_times = []

# Pad
PAD_GAIN = {"intro": 0.85, "build": 0.8, "groove": 0.6, "break": 0.95, "full": 0.68}
for b in range(24):
    sec = section_of(b)
    g = PAD_GAIN[sec]
    a = 1.4 if b == 0 else 0.3
    for m in VOICING[bar_chords[b]]:
        add(pad, bt(b), pad_note(m, BAR + 0.05, a=a, r=0.9) * g)
for m in VOICING[A7s]:                                   # half bar before the end
    add(pad, bt(24), pad_note(m, BAR / 2, a=0.2, r=0.7) * 0.7)
for m in VOICING[Dfin]:                                  # final ringing chord
    add(pad, bt(FINAL), pad_note(m, 3.4, a=0.06, r=0.55, decay_tau=1.8) * 0.95)

# Intro bell arpeggio (logo moment) and a second one at the start of the build
for i, m in enumerate([69, 74, 78, 81, 85]):
    add(bells, 0.25 + i * BEAT / 2, bell_note(m, 3.0, 0.9 - 0.08 * i), pan=-0.4 + 0.2 * i)
for i, m in enumerate([73, 76, 81, 85]):
    add(bells, bt(2) + i * BEAT / 2, bell_note(m, 2.2, 0.45), pan=0.3 - 0.2 * i)

# Bass
for b in range(2, 24):
    sec = section_of(b)
    r = ROOT[bar_chords[b]]
    if sec == "build":
        pat = [(0, 3.5, r, 0.8)]
    elif sec == "break":
        pat = [(0, 3.8, r, 0.65)] if b >= 19 else [(0, 1.5, r, .9), (1.5, 1, r, .7), (2.5, .5, r + 7, .7), (3, 1, r, .8)]
    else:
        pat = [(0, 1.4, r, 1.0), (1.5, .9, r, .75), (2.5, .45, r + 7, .7), (3, .45, r + 12, .6), (3.5, .45, r, .7)]
    for beat, ln, m, v in pat:
        if b == 18 and beat >= 2:   # entering breakdown
            continue
        add(bass, bt(b, beat), bass_note(m, ln * BEAT * 0.95, v))
add(bass, bt(24), bass_note(45, BAR / 2 * 0.95, 0.8))
_bf = bass_note(38, 3.4, 1.0)
add(bass, bt(FINAL), _bf * np.exp(-np.arange(_bf.size) / SR / 1.4))

# Melody pluck with ping-pong delay send
mel_send = new_bus()
for ph_start in range(4, 24, 4):
    ph_idx = (ph_start - 4) // 4
    notes = MEL_A if ph_idx % 2 == 0 else MEL_B
    for beat, ln, m in notes:
        t0 = bt(ph_start, beat)
        bar = ph_start + beat / 4
        if bar >= 24:
            continue
        sec = section_of(bar)
        v = 0.9 + 0.1 * rng.uniform(-1, 1)
        if sec == "break":
            # breakdown: melody moves to the softer bell, an octave down feel kept
            add(bells, t0, bell_note(m, 2.4, 0.75 * v), pan=0.15)
            add(mel_send, t0, bell_note(m, 2.4, 0.4 * v), pan=0.15)
            continue
        s = pluck_note(m, ln * BEAT * 0.9, v)
        add(mel, t0, s, pan=0.1)
        add(mel_send, t0, s * 0.5, pan=0.1)
        if sec == "full":   # doubling an octave up with the bell, wide
            add(bells, t0, bell_note(m + 12, 1.2, 0.28 * v), pan=-0.5)
# last half bar + final notes
for beat, ln, m in [(0, .5, 74), (.5, .5, 76), (1, 1, 79)]:
    add(mel, bt(24, beat), pluck_note(m, ln * BEAT * 0.9, 0.85), pan=0.1)
for i, m in enumerate([74, 78, 81, 85, 88]):
    add(bells, bt(FINAL) + i * 0.13, bell_note(m, 3.9, 0.7 - 0.08 * i), pan=-0.5 + 0.25 * i)

# Arp (soft 8th-note chord tones) in the 2nd half of the groove and the full section
for b in range(12, 24):
    sec = section_of(b)
    if sec not in ("groove", "full"):
        continue
    if b == 18:
        continue
    lvl = 0.16 if sec == "groove" else 0.24
    tones = sorted(VOICING[bar_chords[b]])[1:]
    order = [0, 2, 1, 3, 2, 1, 3, 2]
    for i in range(8):
        m = tones[order[i] % len(tones)] + 12
        add(arp, bt(b, i * 0.5), pluck_note(m, BEAT * 0.4, lvl), pan=0.6 if i % 2 else -0.6)

# Drums
def hats_bar(b, lvl, sixteenths=False):
    for i in range(8):
        sw = 0.05 if i % 2 else 0.0
        v = (0.95 if i % 2 == 0 else 0.6) * lvl * (1 + 0.1 * rng.uniform(-1, 1))
        if i == 7 and b % 2 == 1:
            add(drums, bt(b, i * .5 + sw), hat(v * 0.9, open_=True), pan=0.3)
        else:
            add(drums, bt(b, i * .5 + sw), hat(v), pan=0.3)
        if sixteenths and i % 2 == 1:
            add(drums, bt(b, i * .5 + .25 + sw), hat(v * 0.45), pan=0.35)

def groove_bar(b, full=False, stop_beat=4.0):
    for beat, v in [(0, 1.0), (1.75, 0.55), (2.5, 0.85)]:
        if beat < stop_beat:
            add(drums, bt(b, beat), kick(v)); kick_times.append(bt(b, beat))
    for beat in (1, 3):
        if beat < stop_beat:
            add(drums, bt(b, beat), snare(0.95 + 0.05 * rng.uniform(-1, 1)), pan=-0.05)
    if stop_beat >= 4:
        hats_bar(b, 1.0, sixteenths=full)
    else:
        for i in range(int(stop_beat * 2)):
            add(drums, bt(b, i * .5), hat(0.8 if i % 2 == 0 else 0.5), pan=0.3)

# build: hats fade in from bar 1.25, kick from bar 3
for i in range(2, 24):          # 8ths from beat 1 of bar 1
    tt = bt(1, i * 0.5)
    lvl = 0.35 + 0.5 * i / 24
    add(drums, tt + (0.05 * BEAT if i % 2 else 0), hat(lvl * (1.0 if i % 2 == 0 else 0.65)), pan=0.3)
for beat in (0, 2):
    add(drums, bt(3, beat), kick(0.7)); kick_times.append(bt(3, beat))
add(fx, bt(3), riser(BAR))
for b in range(4, 18):
    groove_bar(b, full=False)
groove_bar(18, stop_beat=2.0)
# breakdown: drums out; a gentle shaker in the last bar + riser into the drop
for i in range(8):
    add(drums, bt(20, i * .5), hat(0.35 + 0.05 * i), pan=0.4)
add(fx, bt(20), riser(BAR))
for b in range(21, 24):
    groove_bar(b, full=True)
add(drums, bt(24), kick(0.9)); kick_times.append(bt(24))
add(drums, bt(24, 1), snare(0.8))
hats_bar(24, 0.8)
kick_times.append(bt(FINAL))
# truncate the hat pattern of bar 24 after the final downbeat
cut = int(bt(FINAL) * SR) + int(0.02 * SR)
fadeN = int(0.02 * SR)
drums_tail = drums[:, cut - fadeN:]
drums_tail[:, :fadeN] *= np.linspace(1, 0, fadeN)
drums_tail[:, fadeN:] = 0
add(drums, bt(FINAL), kick(0.75))

# ---------------------------------------------------------------- processing
# sidechain-style ducking of pad/arp by kick
tt = np.arange(N) / SR
duck = np.ones(N)
for k in kick_times:
    s0 = int(k * SR)
    seg = tt[s0:s0 + int(0.4 * SR)] - k
    d = 1 - 0.28 * np.exp(-seg / 0.12) * np.minimum(seg / 0.005, 1)
    duck[s0:s0 + seg.size] = np.minimum(duck[s0:s0 + seg.size], d)

pad = fft_filter(pad, lo=140, hi=4500) * duck
arp = fft_filter(arp, lo=300, hi=7000) * duck
mel = fft_filter(mel, lo=200, hi=8000)
bells = fft_filter(bells, lo=250, hi=9000)
bass = fft_filter(bass, lo=32, hi=1400)
drums = fft_filter(drums, lo=30, hi=13000)

# ping-pong delay (dotted 8th)
dly = new_bus()
send = fft_filter(mel_send[0] + mel_send[1], lo=400, hi=4500) * 0.5
step = int(0.75 * BEAT * SR)
g = 0.42
for k in range(1, 7):
    ch = (k + 1) % 2
    sh = step * k
    dly[ch, sh:] += send[:N - sh] * g ** k

# algorithmic reverb: synthetic decorrelated exponential-noise impulse response
def make_ir(length=2.6, rt60=2.2, pre=0.02):
    n = int(length * SR)
    t = np.arange(n) / SR
    ir = rng.standard_normal((2, n)) * np.exp(-6.91 * t / rt60)
    # darker tail: blend a low-passed copy that dominates over time
    dark = fft_filter(ir, lo=180, hi=2500)
    bright = fft_filter(ir, lo=180, hi=7000)
    w = np.exp(-t / 0.35)
    ir = bright * w + dark * (1 - w)
    ir *= np.minimum(t / 0.01, 1)
    ir = np.concatenate([np.zeros((2, int(pre * SR))), ir], axis=1)
    return ir / np.sqrt(np.sum(ir ** 2, axis=1, keepdims=True))

def convolve(x, ir):
    n = x.shape[1] + ir.shape[1]
    nf = 1 << (n - 1).bit_length()
    y = np.fft.irfft(np.fft.rfft(x, nf) * np.fft.rfft(ir, nf), nf)
    return y[:, :N]

rev_in = pad * 0.1 + mel * 0.45 + bells * 0.6 + arp * 0.5 + dly * 0.3 + fft_filter(drums, lo=400) * 0.12
rev_in_mono = rev_in.mean(axis=0, keepdims=True).repeat(2, axis=0)
reverb = convolve(rev_in_mono, make_ir()) * duck

mix = (pad * 0.26 + bass * 1.0 + mel * 1.0 + bells * 0.9 + arp * 0.8 + drums * 1.0
       + dly * 0.5 + fx * 1.0 + reverb * 0.22)

# gentle stereo widening of the sides above 300 Hz (mid/side)
mid = (mix[0] + mix[1]) / 2
side = (mix[0] - mix[1]) / 2
side = fft_filter(side, lo=200) * 1.25
mix = np.vstack([mid + side, mid - side])

# bus EQ: clean sub, soften the top
mix = fft_filter(mix, lo=28, hi=15000, slope=0.2)

# very light soft-saturation safety stage, then peak normalize
mix /= np.max(np.abs(mix))
mix = np.tanh(0.6 * mix) / np.tanh(0.6)

# end: tiny fade on the last 0.25 s so the file never stops on a non-zero sample
fe = int(0.25 * SR)
mix[:, -fe:] *= (0.5 + 0.5 * np.cos(np.linspace(0, np.pi, fe)))
mix[:, :32] *= np.linspace(0, 1, 32)

mix *= 10 ** (-1.0 / 20) / np.max(np.abs(mix))
pcm = np.clip(np.round(mix.T * 32767), -32768, 32767).astype("<i2")

out = os.path.join(os.path.dirname(os.path.abspath(__file__)), "musique-pressgo.wav")
with wave.open(out, "wb") as w:
    w.setnchannels(2)
    w.setsampwidth(2)
    w.setframerate(SR)
    w.writeframes(pcm.tobytes())
print("wrote", out, pcm.shape[0] / SR, "s")
