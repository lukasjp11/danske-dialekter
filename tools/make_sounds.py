"""Makes public/lyd/<id>.m4a: the recordings at one speech level, so the TV plays them loud enough.

Run on a Mac (it uses afconvert): uv run --with numpy python tools/make_sounds.py <directory for the originals>
It makes only the files that are not in public/lyd/. It also prints "form", the loudness that the game draws, for each new file.
The length does not change, so the times of "klip" in public/data/phrases.js are correct for the originals and the copies.
"""
import json, os, subprocess, sys, tempfile, wave
from concurrent.futures import ProcessPoolExecutor
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RATE = 44100
STEP = RATE // 200
SPEECH = -14    # dB. The originals are between -34 and -18.
PEAK = 0.89

READ = 'global.window = {}; require(process.argv[1]); console.log(JSON.stringify(window.PHRASES.map((p) => [p.id, p.fra.original, p.klip.fra, p.klip.til])))'


def level(x):
    n = RATE // 20
    rms = np.sqrt((x[:len(x) // n * n].reshape(-1, n) ** 2).mean(1))
    speech = rms[rms > np.percentile(rms, 95) * 0.15]    # Pauses do not count.
    return 20 * np.log10(np.sqrt((speech ** 2).mean()))


def limit(x):
    n = len(x) // STEP + 1
    peaks = np.array([np.abs(x[i * STEP:(i + 1) * STEP]).max(initial=0) for i in range(n)])
    gain = np.minimum(1, PEAK / np.maximum(peaks, 1e-6))
    gain = np.lib.stride_tricks.sliding_window_view(np.pad(gain, 4, 'edge'), 9).min(1)
    smooth = np.hanning(7) / np.hanning(7).sum()
    gain = np.convolve(np.pad(gain, 3, 'edge'), smooth, 'valid')
    return np.clip(x * np.interp(np.arange(len(x)), (np.arange(n) + 0.5) * STEP, gain), -0.95, 0.95)


def shape(x):
    rms = np.array([np.sqrt((part ** 2).mean()) for part in np.array_split(x, 64)])
    return ''.join(str(int(n)) for n in np.round(np.clip(rms / np.percentile(rms, 98), 0, 1) * 9))


def make(job):
    name, url, start, stop, cache = job
    original = os.path.join(cache, name + '.mp3')
    if not os.path.exists(original):
        subprocess.run(['curl', '-sSf', '-m', '60', '-o', original, url], check=True)
    with tempfile.TemporaryDirectory() as tmp:
        wav, loud = os.path.join(tmp, 'a.wav'), os.path.join(tmp, 'b.wav')
        subprocess.run(['afconvert', '-f', 'WAVE', '-d', f'LEI16@{RATE}', '-c', '1', original, wav], check=True)
        with wave.open(wav) as w:
            x = np.frombuffer(w.readframes(w.getnframes()), dtype='<i2') / 32768
        before = level(x)
        for _ in range(4):    # The limiter lowers the level a little each time.
            x = limit(x * 10 ** ((SPEECH - level(x)) / 20))
        with wave.open(loud, 'wb') as w:
            w.setnchannels(1)
            w.setsampwidth(2)
            w.setframerate(RATE)
            w.writeframes((x * 32767).astype('<i2').tobytes())
        subprocess.run(['afconvert', '-f', 'm4af', '-d', 'aac', '-b', '64000', loud, os.path.join(ROOT, 'public', 'lyd', name + '.m4a')], check=True)
    return name, before, level(x), shape(x[int(start * RATE):int(stop * RATE)]), shape(x)


if __name__ == '__main__':
    cache = sys.argv[1]
    os.makedirs(cache, exist_ok=True)
    os.makedirs(os.path.join(ROOT, 'public', 'lyd'), exist_ok=True)
    phrases = json.loads(subprocess.run(['node', '-e', READ, os.path.join(ROOT, 'public', 'data', 'phrases.js')], capture_output=True, text=True, check=True).stdout)
    with ProcessPoolExecutor(6) as pool:
        for name, before, after, clip, full in pool.map(make, [(*p, cache) for p in phrases if not os.path.exists(os.path.join(ROOT, 'public', 'lyd', p[0] + '.m4a'))]):
            print(f"{name:14} {before:6.1f} -> {after:6.1f} dB  klip '{clip}'  form '{full}'")
