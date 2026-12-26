"""Builds js/map-data.js: the coast, the zones of each level and the towns.

Run: uv run --with shapely python tools/build_map.py <directory with DK/SE/DE/NO/PL.geojson>
The coast files are "<CC>-region-01m-4326-2020.geojson" from Eurostat GISCO.
Each parish church gets a Voronoi cell. A zone of the level "svaer" is the union of the cells in
one historical herred, so the zone borders are approximate. tools/areas.csv puts the herreder
together to the larger zones of the levels "normal" and "let".
"over" is the name of the larger zone that a zone belongs to.
"""
import csv, json, math, sys
from pathlib import Path
from shapely import transform, voronoi_polygons
from shapely.geometry import MultiPoint, Point, box, shape
from shapely.ops import unary_union
from shapely.strtree import STRtree

ROOT = Path(__file__).resolve().parent.parent
SRC = Path(sys.argv[1])

# One map unit is 1 km. Keep these constants equal to the constants in js/map.js.
NEIGHBOUR_GAP = 5  # km. Zones on both sides of a narrow fjord are neighbours.
LON0, LAT0, WEST, NORTH = 10.4, 56.1, 7.95, 57.82
KX, KY = 111.32 * math.cos(math.radians(LAT0)), 111.2
WIDTH, HEIGHT = 306, 374
INSET = dict(lon=14.62, lat=55.36, w=44, h=46, x=256, y=6)

def project(lon, lat, inset=False):
    if inset:
        return INSET['x'] + (lon - INSET['lon']) * KX, INSET['y'] + (INSET['lat'] - lat) * KY
    return (lon - WEST) * KX, (NORTH - lat) * KY

def polygons(geom):
    if geom.is_empty: return []
    if geom.geom_type == 'Polygon': return [geom]
    return [g for g in getattr(geom, 'geoms', []) if g.geom_type == 'Polygon']

def to_map(geom, inset):
    return transform(geom, lambda xy: [project(lon, lat, inset) for lon, lat in xy])

def path(geom, tol=0.18, min_area=0.25):
    out = []
    for p in polygons(geom.simplify(tol)):
        if p.area < min_area: continue
        for ring in [p.exterior, *p.interiors]:
            pts = [f'{x:.1f} {y:.1f}' for x, y in ring.coords[:-1]]
            out.append('M' + 'L'.join(pts) + 'Z')
    return ''.join(out)

def load(cc):
    d = json.loads((SRC / f'{cc}.geojson').read_text())
    return unary_union([shape(f['geometry']).buffer(0) for f in d.get('features', [d])])

def bornholm(lon): return lon > 14

land = {cc: load(cc) for cc in ('DK', 'SE', 'DE', 'NO', 'PL')}
frame = box(0, 0, WIDTH, HEIGHT)
hole = box(INSET['x'], INSET['y'], INSET['x'] + INSET['w'], INSET['y'] + INSET['h'])

main_dk = to_map(land['DK'].intersection(box(7.5, 54.3, 13.5, 58)), False).buffer(0)
born_dk = to_map(land['DK'].intersection(box(14.5, 54.9, 15.3, 55.4)), True).buffer(0)
clip = box(7, 54, 14, 58.3)
other = {cc: to_map(land[cc].intersection(clip), False).buffer(0).intersection(frame).difference(hole) for cc in ('SE', 'DE')}

# A phone is taller than the map, so it also shows the land outside the frame.
WIDE = box(-260, -260, WIDTH + 260, HEIGHT + 260)
around = unary_union([to_map(land[cc].intersection(box(3, 51, 20, 61)), False).buffer(0) for cc in ('SE', 'DE', 'NO', 'PL')]).intersection(WIDE).difference(hole)

def table(name):
    with open(ROOT / 'tools' / name, encoding='utf-8') as f:
        return list(csv.DictReader(f))

rows = table('sogne.csv')
groups_of = {r['herred']: {'let': r['let'], 'normal': r['normal'], 'svaer': r['herred']} for r in table('areas.csv')}
plain = lambda name: name.split(' (')[0]
over = {'let': {}, 'normal': {g['normal']: plain(g['let']) for g in groups_of.values()}, 'svaer': {g['svaer']: plain(g['normal']) for g in groups_of.values()}}
cells_of = []
for part, dk, inset in ((False, main_dk, False), (True, born_dk, True)):
    pts, names = [], []
    seen = set()
    for r in rows:
        lon, lat = float(r['lon']), float(r['lat'])
        if bornholm(lon) != part: continue
        p = project(lon, lat, inset)
        key = (round(p[0], 2), round(p[1], 2))
        if key in seen or Point(p).distance(dk) > 3: continue
        seen.add(key); pts.append(Point(p)); names.append(r['herred'])
    cells = list(voronoi_polygons(MultiPoint(pts), extend_to=dk.envelope.buffer(20)).geoms)
    tree = STRtree(cells)
    cells_of.append((part, dk, [(name, cells[next(i for i in tree.query(pt) if cells[i].covers(pt))]) for pt, name in zip(pts, names)]))

def zones_of(level):
    zones = []
    for part, dk, cells in cells_of:
        groups = {}
        for herred, cell in cells:
            groups.setdefault(groups_of[herred][level], []).append(cell)
        shapes = {name: unary_union(cs).buffer(0).intersection(dk) for name, cs in groups.items()}
        # An enclave is too small for a pin, so it goes to the neighbour with the longest common border.
        for name in list(shapes):
            pieces = sorted(polygons(shapes[name]), key=lambda p: -p.area)
            for piece in pieces[1:]:
                border = {n: s.buffer(.05).intersection(piece.exterior).length for n, s in shapes.items() if n != name}
                near = max(border, key=border.get, default=None)
                if near and piece.area < 60 and border[near] > .6 * piece.exterior.length:
                    shapes[name] = shapes[name].difference(piece.buffer(.01))
                    shapes[near] = unary_union([shapes[near], piece.buffer(.02)]).buffer(0)
        zones += [(name, d, part, zone) for name, zone in sorted(shapes.items()) for d in [path(zone)] if d]
    near = [[j for j, (_, _, other, b) in enumerate(zones) if j != i and part == other and a.distance(b) <= NEIGHBOUR_GAP]
            for i, (_, _, part, a) in enumerate(zones)]
    areas = sorted(zone.area for *_, zone in zones)
    print(level, len(zones), 'zones; median', round(areas[len(areas) // 2]), 'km2; smallest', [(n, round(z.area)) for n, _, _, z in sorted(zones, key=lambda z: z[3].area)[:4]])
    print('  more than one large piece', [(n, k) for n, _, _, z in zones for k in [sum(p.area > 25 for p in polygons(z))] if k > 1])
    print('  no neighbours', [zones[i][0] for i, nb in enumerate(near) if not nb], 'covered', round(sum(areas) / (main_dk.area + born_dk.area), 3))
    return [dict(navn=plain(n), d=d, naboer=nb, **({'over': over[level][n]} if n in over[level] else {})) for (n, d, _, _), nb in zip(zones, near)]

towns = [('Skagen', 10.583, 57.721), ('Hjørring', 9.983, 57.464), ('Frederikshavn', 10.537, 57.441), ('Aalborg', 9.922, 57.048),
 ('Thisted', 8.695, 56.957), ('Nykøbing M', 8.862, 56.795), ('Lemvig', 8.31, 56.549), ('Struer', 8.589, 56.491), ('Holstebro', 8.617, 56.36),
 ('Ringkøbing', 8.244, 56.09), ('Herning', 8.977, 56.139), ('Skive', 9.031, 56.567), ('Viborg', 9.402, 56.451), ('Hobro', 9.79, 56.64),
 ('Randers', 10.039, 56.461), ('Grenaa', 10.878, 56.416), ('Silkeborg', 9.545, 56.17), ('Aarhus', 10.21, 56.156), ('Horsens', 9.85, 55.861),
 ('Vejle', 9.536, 55.709), ('Kolding', 9.472, 55.491), ('Varde', 8.481, 55.621), ('Esbjerg', 8.452, 55.467), ('Ribe', 8.762, 55.33),
 ('Haderslev', 9.489, 55.253), ('Tønder', 8.867, 54.933), ('Aabenraa', 9.418, 55.044), ('Sønderborg', 9.792, 54.909), ('Middelfart', 9.73, 55.506),
 ('Odense', 10.388, 55.396), ('Svendborg', 10.61, 55.06), ('Nyborg', 10.79, 55.312), ('Rudkøbing', 10.71, 54.936), ('Kalundborg', 11.089, 55.68),
 ('Holbæk', 11.716, 55.717), ('Slagelse', 11.354, 55.403), ('Næstved', 11.761, 55.23), ('Køge', 12.182, 55.458), ('Roskilde', 12.08, 55.642),
 ('København', 12.568, 55.676), ('Helsingør', 12.592, 56.036), ('Nakskov', 11.136, 54.83), ('Nykøbing F', 11.87, 54.769), ('Stege', 12.286, 54.987),
 ('Rønne', 14.706, 55.101), ('Tranebjerg', 10.59, 55.833)]

data = dict(width=WIDTH, height=HEIGHT, inset=INSET,
            denmark=path(main_dk) + path(born_dk), sweden=path(other['SE']), germany=path(other['DE']), around=path(around, .5, 4),
            levels={level: zones_of(level) for level in ('let', 'normal', 'svaer')},
            towns=[dict(navn=n, x=round(p[0], 1), y=round(p[1], 1)) for n, lon, lat in towns for p in [project(lon, lat, bornholm(lon))]])
(ROOT / 'public' / 'js' / 'map-data.js').write_text('/* Generated by tools/build_map.py. Do not edit. */\nwindow.MAP = ' + json.dumps(data, ensure_ascii=False, separators=(',', ':')) + ';\n', encoding='utf-8')
