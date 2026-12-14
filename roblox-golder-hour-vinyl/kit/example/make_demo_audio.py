"""Synthesizes the 10 s demo sound bed (pad + pluck arp + cut whooshes + tag pops) -> mix.wav. No voice-over."""
import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, lfilter
SR = 44100; N = int(SR * 10.0); L = np.zeros(N); R = np.zeros(N); rng = np.random.default_rng(7)
t = np.arange(N) / SR
def add(sig, at, pan=0.0, gain=1.0):
    i = int(at * SR); n = min(len(sig), N - i)
    if n <= 0: return
    L[i:i+n] += sig[:n] * gain * (1 - max(0, pan)); R[i:i+n] += sig[:n] * gain * (1 + min(0, pan))
def tone(f, d, att=0.01, rel=0.2, kind='sin'):
    x = np.arange(int(SR * d)) / SR; w = np.sin(2*np.pi*f*x) if kind == 'sin' else 2*np.abs(2*((f*x) % 1) - 1) - 1
    env = np.minimum(1, x/att) * np.exp(-x/rel); return w * env
def whoosh(d=0.28):
    n = int(SR*d); x = rng.standard_normal(n); b, a = butter(2, [400/(SR/2), 5000/(SR/2)], 'band'); y = lfilter(b, a, x)
    env = np.sin(np.linspace(0, np.pi, n))**2; return y * env * 0.5
# pad: C - Am - F - G  (2.5 s each, 120 bpm feel)
chords = [[261.6, 329.6, 392.0], [220.0, 261.6, 329.6], [174.6, 220.0, 261.6], [196.0, 246.9, 293.7]]
for ci, ch in enumerate(chords):
    for f in ch:
        x = np.arange(int(SR*2.8)) / SR; env = np.minimum(1, x/0.5) * np.minimum(1, (2.8 - x)/0.6)
        add(np.sin(2*np.pi*f*x) * env * 0.05 + np.sin(2*np.pi*f*2.003*x) * env * 0.012, ci * 2.5, 0, 1)
# pluck arpeggio, 8ths @ 120 bpm
for k in range(20):
    ch = chords[min(3, int(k * 0.25 / 2.5))]; f = ch[k % 3] * 2
    add(tone(f, 0.35, 0.004, 0.09, 'tri') * 0.07, k * 0.25 + 0.05, (-1) ** k * 0.3)
# bass
for ci, ch in enumerate(chords): add(tone(ch[0] / 2, 2.4, 0.03, 1.2) * 0.12, ci * 2.5)
# whooshes on cuts, pops on tags, chime on the wave-back
for c in [1.45, 3.0, 4.1, 5.3, 6.55, 7.75, 8.7]: add(whoosh(), c - 0.12, 0, 0.6)
for tp, f in [(1.55, 660), (1.9, 784), (4.4, 880), (5.45, 988), (8.75, 1175)]: add(tone(f, 0.25, 0.002, 0.07) * 0.22 + tone(f * 2, 0.25, 0.002, 0.04) * 0.06, tp)
for j, f in enumerate([1047, 1319, 1568, 2093]): add(tone(f, 0.5, 0.002, 0.18) * 0.1, 4.12 + j * 0.06, (-1) ** j * 0.4)
add(tone(110, 0.5, 0.005, 0.2) * 0.25, 5.45); add(tone(55, 0.8, 0.005, 0.35) * 0.3, 8.7)
fade = np.clip((9.9 - t) / 0.5, 0, 1); L *= fade; R *= fade
m = max(np.abs(L).max(), np.abs(R).max()); out = np.stack([L, R], 1) / m * 0.85
wavfile.write('mix.wav', SR, (out * 32767).astype(np.int16)); print('mix.wav', N / SR, 's')
