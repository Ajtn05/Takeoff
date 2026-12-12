"""Build the offline Katipunan and Marikina scenery from OpenStreetMap.

python3 scripts/import-surroundings.py water.json surround{0,1,2,3,4}.json
Use /api/0.6/relation/1723155/full.json for the Marikina River and
https://api.openstreetmap.org/api/0.6/map.json?bbox= with these crops:
121.067,14.628,121.079,14.640    121.067,14.640,121.079,14.652
121.079,14.628,121.091,14.640    121.079,14.640,121.091,14.652
121.091,14.628,121.096,14.652
"""

import argparse

from import_utils import DATA_DIRECTORY, parse_retrieval_date, read_json, write_json

WEST, NORTH, EAST, SOUTH = -1230, -1280, 1830, 1280
WIDTHS = {'primary': 10, 'primary_link': 6, 'secondary': 9, 'tertiary': 7,
          'residential': 5.5, 'unclassified': 5, 'service': 4}


def river_ring(ways):
    """Join the relation's outer members and crop to the scenery margin."""
    chain = ways.pop()
    while ways:
        for i, segment in enumerate(ways):
            if segment[-1] == chain[-1]:
                segment = segment[::-1]
            if segment[0] == chain[-1]:
                chain.extend(segment[1:])
                ways.pop(i)
                break
        else:
            raise ValueError('Disconnected river bank')
    if chain[0] != chain[-1]:
        raise ValueError('Unclosed river bank')
    ring = chain[:-1]
    for axis, value, sign in [(0, WEST, 1), (0, EAST, -1), (1, NORTH, 1), (1, SOUTH, -1)]:
        out = []
        for a, b in zip(ring, ring[1:] + ring[:1]):
            da = sign * (a[axis] - value)
            db = sign * (b[axis] - value)
            if da >= 0:
                out.append(a)
            if da * db < 0:
                out.append([round(u + da / (da - db) * (v - u), 1) for u, v in zip(a, b)])
        ring = out
    return ring


def measurement(tags, key, default):
    try:
        return float(tags[key].split(';')[0].split()[0].removesuffix('m'))
    except (KeyError, ValueError, IndexError):
        return default


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('river')
    parser.add_argument('tiles', nargs='+')
    parser.add_argument('--retrieved', type=parse_retrieval_date, default=parse_retrieval_date())
    args = parser.parse_args()
    campus = read_json(DATA_DIRECTORY / 'ateneo-campus.json')
    origin = campus['origin']
    sx, sz = campus['metersPerDegree']
    skip = {f['id'] for f in campus['features']}
    nodes, ways = {}, {}
    for path in [*args.tiles, args.river]:
        for e in read_json(path)['elements']:
            if e['type'] == 'node':
                nodes[e['id']] = [round((e['lon'] - origin['longitude']) * sx, 1),
                                  round((origin['latitude'] - e['lat']) * sz, 1)]
            if e['type'] == 'way':
                ways[e['id']] = e
            if e['type'] == 'relation' and e['id'] == 1723155:
                banks = [m['ref'] for m in e['members'] if m['role'] == 'outer']

    river = river_ring([[nodes[n] for n in ways[ref]['nodes']] for ref in banks])
    streets, buildings = [], []
    for key, way in sorted(ways.items()):
        tags = way.get('tags', {})
        road = tags.get('highway')
        if key in skip or ('building' not in tags and road not in WIDTHS):
            continue
        points = [nodes[n] for n in way['nodes']]
        if not any(WEST <= x <= EAST and NORTH <= z <= SOUTH for x, z in points):
            continue
        if road in WIDTHS:
            if tags.get('tunnel') == 'yes' or tags.get('area') == 'yes':
                continue
            lanes = measurement(tags, 'lanes', 0)
            w = measurement(tags, 'width', lanes * 3.3 if lanes else WIDTHS[road])
            street = {'points': points, 'width': round(max(2, min(21, w)), 1)}
            if road.startswith('primary'):
                street['arterial'] = True
            if key in (4935636, 4935911, 54032394, 54032395):
                street['bridge'] = tags['name']
            streets.append(street)
        elif points[0] == points[-1] and tags['building'] not in ('no', 'roof'):
            area = abs(sum(x*v - z*u for (x,z),(u,v) in zip(points,points[1:]))) / 2
            if area < 28:
                continue
            # Remove duplicate vertices introduced by decimetre quantization.
            plan = [q for i, q in enumerate(points[:-1]) if q != points[i+1]]
            if len(plan) < 3:
                continue
            estimate = 1 + key % 2 if area < 180 else 2 + key % 3
            levels = measurement(tags, 'building:levels', estimate)
            height = measurement(tags, 'height', levels * 3.35)
            item = {'points': plan, 'height': round(min(190, max(2.8, height)), 1)}
            if height >= 30 and 'name' in tags:
                item['name'] = tags['name']
            buildings.append(item)
    data = {'retrieved': args.retrieved.isoformat(), 'source': 'https://www.openstreetmap.org/',
            'attribution': campus['attribution'], 'license': campus['license'],
            'origin': origin, 'metersPerDegree': campus['metersPerDegree'],
            'river': river, 'streets': streets, 'buildings': buildings}
    write_json(DATA_DIRECTORY / 'ateneo-surroundings.json', data)
    print(f'Wrote {len(buildings)} buildings, {len(streets)} streets and {len(river)} bank vertices')


if __name__ == '__main__':
    main()
