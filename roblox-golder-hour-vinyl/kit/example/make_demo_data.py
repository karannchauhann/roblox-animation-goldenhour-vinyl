"""Writes data.js for the 10 s Vinyl Golden Hour demo WITHOUT a voice-over (hand-timed words, synthetic loudness).
Real films use align.py on the user's recorded audio instead; this only exists so the demo can render captions."""
import json, re
LINES = [  # (start, end, text) per phrase, spoken order
    (0.30, 2.70, 'My neighbors wave at me every morning.'),
    (3.10, 4.75, 'Today, I waved back.'),
    (5.40, 7.40, 'Now the whole street follows me.'),
    (7.80, 9.50, 'Please. Stop. Waving.')]
W = []
for a, b, text in LINES:
    ws = text.split(); lens = [len(re.sub(r'[^A-Za-z]', '', w)) + 1.5 for w in ws]; tot = sum(lens); t = a
    for w, l in zip(ws, lens):
        d = (b - a) * l / tot; W.append([round(t, 2), round(t + d, 2), w, 'N']); t += d
ch, cur = [], []
for i, w in enumerate(W):
    cur.append(i); nx = W[i + 1] if i + 1 < len(W) else None
    if len(cur) == 3 or re.search(r'[.,?!…]$', w[2]) or not nx: ch.append([W[cur[0]][0], W[cur[-1]][1], cur]); cur = []
import math
env = [round(0.55 + 0.45 * math.sin(f * 0.9), 2) if any(w[0] <= f / 30 <= w[1] for w in W) else 0.0 for f in range(330)]
open('data.js', 'w').write(f'export const WORDS={json.dumps(W)};\nexport const CHUNKS={json.dumps(ch)};\nexport const ENV={json.dumps(env)};\nexport const AUDIO_DUR=9.5;\n')
print(len(W), 'words,', len(ch), 'chunks')
