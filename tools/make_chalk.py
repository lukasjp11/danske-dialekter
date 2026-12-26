"""Makes js/chalk-letters.js: the outline and the pen strokes of each letter in the Kalam font.

Run: uv run --with fonttools,brotli,numpy,scipy,scikit-image,pillow python tools/make_chalk.py
A letter is drawn as an image and thinned to its centre lines. The lines that continue best through each
junction become one stroke. js/chalk.js draws the strokes inside the outline, so the letter looks written.
"""
import json, os, tempfile
import numpy as np
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont
from PIL import Image, ImageDraw, ImageFont
from scipy.ndimage import distance_transform_edt, label
from skimage.morphology import skeletonize

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LETTERS = "abcdefghijklmnopqrstuvwxyzæøåABCDEFGHIJKLMNOPQRSTUVWXYZÆØÅ0123456789.,:;?!…-'éÉöäü"
SIZE = 300                 # Pixels to the em.
UNIT = 1000 / SIZE         # The file has 1000 units to the em.
AROUND = [(-1, -1), (-1, 0), (-1, 1), (0, -1), (0, 1), (1, -1), (1, 0), (1, 1)]


def branches(skeleton):
    """The lines between the ends and the junctions of a skeleton, and the centre of each junction."""
    points = set(map(tuple, np.argwhere(skeleton)))

    def neighbours(p):
        found = [(p[0] + a, p[1] + b) for a, b in AROUND if (p[0] + a, p[1] + b) in points]
        # A diagonal step next to a straight step is not a branch of its own.
        return [q for q in found if not (q[0] != p[0] and q[1] != p[1] and ((p[0], q[1]) in points or (q[0], p[1]) in points))]

    graph = {p: neighbours(p) for p in points}
    crossing = {p for p in points if len(graph[p]) > 2}
    junction, count = {}, 0
    for start in crossing:
        if start in junction:
            continue
        junction[start], queue = count, [start]
        while queue:
            p = queue.pop()
            for a, b in AROUND:
                q = (p[0] + a, p[1] + b)
                if q in crossing and q not in junction:
                    junction[q] = count
                    queue.append(q)
        count += 1
    centres = {k: np.mean([p for p in junction if junction[p] == k], axis=0) for k in range(count)}

    def walk(p, q):
        path = [p, q]
        while q not in crossing:
            onward = [r for r in graph[q] if r != path[-2]]
            if not onward:
                break
            q = onward[0]
            path.append(q)
            if q == path[0]:
                break
        return path

    seen, lines = set(), []
    for p in [p for p in points if len(graph[p]) != 2]:
        if not graph[p]:
            lines.append(([p], None, None))
        for q in graph[p]:
            if (p, q) in seen or (p in crossing and q in crossing and junction[p] == junction[q]):
                continue
            path = walk(p, q)
            seen |= {(path[0], path[1]), (path[-1], path[-2])}
            lines.append((path, junction.get(path[0]), junction.get(path[-1])))
    closed = points - {p for line in lines for p in line[0]} - crossing
    while closed:
        p = min(closed)
        path = walk(p, graph[p][0]) if graph[p] else [p]
        lines.append((path, None, None))
        closed -= set(path)
    return lines, centres


def join(lines, centres, radius):
    """Join the two lines that continue best through a junction, until no pair is left."""
    def direction(i, end):
        path = lines[i][0] if end == 0 else lines[i][0][::-1]
        step = path[min(len(path) - 1, int(radius * 1.6) + 2)] - path[0]
        return step / (np.linalg.norm(step) + 1e-9)

    while True:
        pair = None
        for k in centres:
            ends = [(i, end) for i, line in enumerate(lines) for end in (0, 1) if line[1 + end] == k]
            options = [(float(direction(*a) @ direction(*b)), a, b) for n, a in enumerate(ends) for b in ends[n + 1:] if a[0] != b[0]]
            best = min(options, default=None, key=lambda o: o[0])
            if best and (best[0] < -0.35 or len(ends) == 2):
                pair = best[1:]
                break
        if not pair:
            return lines
        (i, end_a), (j, end_b) = pair
        a, a0, a1 = lines[i]
        b, b0, b1 = lines[j]
        if end_a == 0:
            a, a0 = a[::-1], a1
        if end_b == 1:
            b, b1 = b[::-1], b0
        lines = [line for n, line in enumerate(lines) if n not in (i, j)] + [[a + b[1:], a0, b1]]


def smooth(path):
    path = np.array(path)
    if len(path) < 2:
        return path, 0
    along = np.r_[0, np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))]
    at = np.linspace(0, along[-1], max(2, int(along[-1] / 9) + 1))
    path = np.c_[np.interp(at, along, path[:, 0]), np.interp(at, along, path[:, 1])]
    if len(path) > 4:
        path[1:-1] = (path[:-2] + 2 * path[1:-1] + path[2:]) / 4
    return path, along[-1]


def written(path, radius):
    """A hand writes from the top down and from the left to the right."""
    if len(path) < 2 or (len(path) > 8 and np.linalg.norm(path[0] - path[-1]) < radius):
        return path
    down, right = path[-1] - path[0]
    flat = abs(right) > abs(down) * 1.3
    return path[::-1] if (right < 0 if flat else down < 0) else path


def strokes(image):
    ink = np.array(image) > 127
    depth = distance_transform_edt(ink)
    parts, count = label(ink, np.ones((3, 3)))
    found = []
    for n in range(1, count + 1):
        part = parts == n
        radius = (depth * part).max()
        lines, centres = branches(skeletonize(part))
        kept = []
        for path, a, b in lines:
            spur = (a is None) != (b is None) and len(path) < radius * 1.25 and len(lines) > 1
            if spur:
                continue
            path = [np.array(p, float) for p in path]
            if a is not None:
                path[0] = centres[a]
            if b is not None:
                path[-1] = centres[b]
            kept.append([path, a, b])
        for path, _, _ in join(kept, centres, radius):
            path, length = smooth(path)
            path = written(path, radius)
            widths = [2 * depth[min(depth.shape[0] - 1, round(y)), min(depth.shape[1] - 1, round(x))] for y, x in path]
            down, right = np.abs(path[-1] - path[0])
            found.append({
                'path': path,
                'width': max(1.25 * np.median(widths), 1.08 * max(widths)),
                # Dots come last and short cross lines after the stem, as in handwriting.
                'order': (length < radius * 1.5, right > 2 * down and length < 130, path[:, 1].min() + 0.15 * path[0, 0]),
            })
    return sorted(found, key=lambda s: s['order'])


def main():
    font = TTFont(os.path.join(ROOT, 'public', 'fonts', 'kalam-latin-400.woff2'))
    em, names, glyphs = font['head'].unitsPerEm, font.getBestCmap(), font.getGlyphSet()
    font.flavor = None
    with tempfile.NamedTemporaryFile(suffix='.ttf') as file:
        font.save(file.name)
        draw = ImageFont.truetype(file.name, SIZE)
    letters = {}
    left, base = SIZE // 2, SIZE * 2
    for letter in LETTERS:
        pen = SVGPathPen(glyphs, ntos=lambda v: str(round(v)))
        glyphs[names[ord(letter)]].draw(TransformPen(pen, (1000 / em, 0, 0, -1000 / em, 0, 0)))
        image = Image.new('L', (SIZE * 2, SIZE * 3))
        ImageDraw.Draw(image).text((left, base), letter, font=draw, fill=255, anchor='ls')
        lines = []
        for s in strokes(image):
            path = s['path'] if len(s['path']) > 1 else [s['path'][0], s['path'][0] + [0, 1]]
            lines.append([round(s['width'] * UNIT), 'M' + 'L'.join(f'{round((x - left) * UNIT)} {round((y - base) * UNIT)}' for y, x in path)])
        letters[letter] = [pen.getCommands(), lines]
    data = {'ascent': round(font['hhea'].ascent / em, 4), 'descent': round(-font['hhea'].descent / em, 4), 'letters': letters}
    with open(os.path.join(ROOT, 'public', 'js', 'chalk-letters.js'), 'w', encoding='utf-8') as out:
        out.write('// Auto-generated by tools/make_chalk.py. 1000 units to the em: the outline, then [width, centre line] of each stroke.\n')
        out.write('window.CHALK = ' + json.dumps(data, ensure_ascii=False, separators=(',', ':')) + ';\n')
    print(len(letters), 'letters')


if __name__ == '__main__':
    main()
