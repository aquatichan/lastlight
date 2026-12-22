"""Mixes the demo video's sound: the narration in front, the game underneath.
Usage: python3 scripts/mix-demo.py <game.wav> <docs/narration.mp3> <docs/narration.srt> <out.wav>   (needs numpy and ffmpeg)"""
import re, subprocess, sys
import numpy as np

SR, LEAD, LENGTH = 48000, 3.4 - 2 / 60, 5088 / 60   # the voice starts after the title card
PRESS = 61 / 60                                     # the game's sound starts a second before the first frame
game_in, voice_in, srt_in, out = sys.argv[1:5]


def load(path, filters='anull'):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-af', filters, '-ar', str(SR), '-ac', '2', '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).reshape(-1, 2).astype(np.float64)


def loud(x):
    """Integrated loudness, LUFS."""
    log = subprocess.run(['ffmpeg', '-hide_banner', '-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', '-', '-af', 'ebur128', '-f', 'null', '-'], input=x.astype(np.float32).tobytes(), capture_output=True).stderr.decode()
    return float(re.findall(r'I:\s+(-?[\d.]+) LUFS', log)[-1])


def cut(x, a, b):
    return x[int(a * SR):int(b * SR)]


n = int(LENGTH * SR)
fit = lambda x: np.pad(x, ((0, max(0, n - len(x))), (0, 0)))[:n]
# A little less mud, a little more consonant, and gentle compression, so it sits in front.
voice = load(voice_in, 'highpass=f=75,equalizer=f=260:t=q:w=1:g=-2,equalizer=f=3200:t=q:w=0.9:g=2.5,highshelf=f=8500:g=1.5,acompressor=threshold=-22dB:ratio=2.5:attack=8:release=140:makeup=1.5')
voice = voice * 10 ** ((-14.6 - loud(voice)) / 20)
voice = fit(np.concatenate([np.zeros((int(LEAD * SR), 2)), voice]))
game = fit(load(game_in)[int(PRESS * SR):])

sec = lambda s: sum(float(p) * m for p, m in zip(s.replace(',', '.').split(':'), (3600, 60, 1)))
spoken = [tuple(sec(t) for t in m) for m in re.findall(r'(\S+) --> (\S+)', open(srt_in).read())]
parts = {'title': (0.3, 12), 'run': (15.7, 26), 'feed': (27.2, 34.9), 'bridge': (35, 40.9), 'coast': (41, 52), 'sleeper': (52.3, 56.5), 'morning run': (56.6, 62.5), 'your night': (62.7, 67.3), 'dawn': (68.7, 74.5)}
# How far under the voice each part sits. The Sleeper gets more room, because its lullaby is the point of the shot.
under = {'sleeper': 13, 'dawn': 16}
points = [(-9, 0.0)]
print(f'voice {loud(cut(voice, LEAD, LEAD + 74.5)):.1f} LUFS')
for name, (a, b) in parts.items():
    raw = loud(cut(game, a + LEAD, b + LEAD))
    want = -14.6 - under.get(name, 18)
    points += [(a, want - raw), (b, want - raw)]
    print(f'{name:12s} raw {raw:6.1f}  gain {want - raw:+5.1f} dB')
# Before and after the voice, the game can be itself.
full = -19.0
open_gain = full - loud(cut(game, 0, LEAD))
close_gain = min(6.0, full - loud(cut(game, 75.4 + LEAD, 80.5 + LEAD)))
points = [(-9, open_gain), (-0.35, open_gain)] + points[1:] + [(75.5, close_gain), (99, close_gain)]
t = np.arange(n) / SR - LEAD
gain = np.interp(t, *zip(*points))
k = int(0.12 * SR)
run = np.cumsum(np.pad(gain, (k + 1, k), mode='edge'))
gain = (run[2 * k + 1:] - run[:-2 * k - 1]) / (2 * k + 1)
fade = np.clip((LENGTH - np.arange(n) / SR) / 1.4, 0, 1) ** 1.5 * np.clip(np.arange(n) / SR / 0.25, 0, 1)
bed = game * (10 ** (gain / 20) * fade)[:, None]
talk = np.zeros(n, bool)
for a, b in spoken:
    talk[int((a + LEAD) * SR):int((b + LEAD) * SR)] = True
for name, (a, b) in parts.items():
    m = talk[int((a + LEAD) * SR):int((b + LEAD) * SR)]
    print(f'{name:12s} game under voice by {loud(cut(voice, a + LEAD, b + LEAD)[m]) - loud(cut(bed, a + LEAD, b + LEAD)[m]):.1f} dB')
raw = (voice + bed).astype(np.float32).tobytes()
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', '-', '-af', 'alimiter=limit=0.8:attack=2:release=60:level=0,aresample=48000', '-c:a', 'pcm_s24le', out], input=raw, check=True)
