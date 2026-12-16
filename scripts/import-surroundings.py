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

# The enclosing building ways stop at the parking/retail deck. Heights
# and level numbers on the parts are absolute from the same ground floor.
UPPER_FLOORS = {
    1066990136: [1066990138, 1066990132],  # Vista Pointe
    290831035: [951735051],              # 309 Katipunan
    160265610: [1066990143],             # Torre Lorenzo Loyola
    1066990141: [1066990139],            # Hawthorne Heights
}
# Way 1066990142 v3 retains v2's tower nodes but only a land-use tag.
# Way 92613949 is the entire property, including the outdoor parking.
BLUE = 1066990142
BLUE_PROPERTY = 92613949
# These are open structures, not buildings filled down to the pavement.
# Estimated ridge or canopy heights in metres. Keep the original roof plans.
VENUE_ROOFS = {
    117041546: 6.1,  # Shell, tagged roof=retail
    117041547: 6.3,  # Petron La Vista
    283053237: 6.0,  # Petron by the flyover
    290848355: 11.6,  # The Pop Up, beside Xavierville Avenue
    416850599: 12.8,  # U.P. Town Center Events Center
    416850621: 6.4,   # South drop-off
    814067582: 5.1,   # Katipunan entrance
}
UPTC_WEST = 416850629
UPTC_PROPERTY = 51260262
# Crossings from north to south. Follow each mapped staircase out to
# its sidewalk node, including the service branch into Regis Center.
FOOTBRIDGES = {
    444100090: [444100347, 444100348],
    156572891: [1063009576, 1072707174, 156572886],
    5056070: [139505886, 139505887],
    25129202: [138252967, 1072707173, 1072707172],
    28483220: [1072707171, 1072707170, 1278281971, 1278281970],
}
REGIS_LINK = 138252971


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
    nodes, ways, crossings, trees = {}, {}, set(), {}
    for path in [*args.tiles, args.river]:
        for e in read_json(path)['elements']:
            if e['type'] == 'node':
                nodes[e['id']] = [round((e['lon'] - origin['longitude']) * sx, 1),
                                  round((origin['latitude'] - e['lat']) * sz, 1)]
                tags = e.get('tags', {})
                if tags.get('highway') == 'crossing' and tags.get('crossing') != 'unmarked':
                    crossings.add(e['id'])
                if tags.get('natural') == 'tree':
                    trees[e['id']] = nodes[e['id']]
            if e['type'] == 'way':
                ways[e['id']] = e
            if e['type'] == 'relation' and e['id'] == 1723155:
                banks = [m['ref'] for m in e['members'] if m['role'] == 'outer']

    river = river_ring([[nodes[n] for n in ways[ref]['nodes']] for ref in banks])

    def outline(key):
        return [nodes[n] for n in ways[key]['nodes']]

    footbridges = []
    for key, stairs in FOOTBRIDGES.items():
        deck = outline(key)
        approaches = []
        for ref in stairs:
            path = outline(ref)
            # Connect short landing ways between the stairs and the deck.
            _, end, landing = min((sum((a - b)**2 for a, b in zip(q, p)), i, p)
                                  for i, q in enumerate(path) for p in deck)
            approaches.append([landing, path[-1] if end == 0 else path[0]])
        bridge = {'points': deck, 'stairs': approaches}
        if key == 25129202:
            bridge['link'] = outline(REGIS_LINK)
        footbridges.append(bridge)
    streets, buildings, groves, clearings = [], [], [], []
    for key, way in sorted(ways.items()):
        tags = way.get('tags', {})
        road = tags.get('highway')
        woodland = (tags.get('landuse') == 'forest' or tags.get('natural') == 'wood'
                    or tags.get('leisure') in ('park', 'garden'))
        clearing = (tags.get('leisure') in ('pitch', 'swimming_pool', 'playground', 'track')
                    or tags.get('natural') == 'water' or tags.get('amenity') == 'parking')
        if key in skip or key == BLUE_PROPERTY:
            continue
        if not ('building' in tags or key in VENUE_ROOFS or key == BLUE or road in WIDTHS or woodland or clearing):
            continue
        points = outline(key)
        if not any(WEST <= x <= EAST and NORTH <= z <= SOUTH for x, z in points):
            continue
        if road in WIDTHS:
            if tags.get('tunnel') == 'yes' or tags.get('area') == 'yes':
                continue
            lanes = measurement(tags, 'lanes', 0)
            avenue = tags.get('name') == 'Katipunan Avenue' and road == 'primary'
            cycle = tags.get('cycleway:right') == 'lane'
            estimate = lanes * 3.3 if lanes else WIDTHS[road]
            if avenue and cycle and lanes:
                estimate = lanes * 3.1 + 1.35
            w = measurement(tags, 'width', estimate)
            street = {'points': points, 'width': round(max(2, min(24, w)), 2)}
            if road.startswith('primary'):
                street['arterial'] = True
                if lanes:
                    street['lanes'] = int(lanes)
                if avenue:
                    street['avenue'] = True
                if cycle:
                    street['cycleLane'] = True
                marked = [i for i, n in enumerate(way['nodes']) if n in crossings]
                if marked:
                    street['crossings'] = marked
            if key in (4935636, 4935911, 54032394, 54032395):
                street['bridge'] = tags['name']
            streets.append(street)
        elif points[0] != points[-1]:
            continue
        elif key == BLUE:
            buildings.append({'id': key, 'name': ways[BLUE_PROPERTY]['tags']['name'],
                              'points': points[:-1], 'forecourt': outline(BLUE_PROPERTY)[:-1],
                              'height': 132.2, 'levels': 41})
        elif key in VENUE_ROOFS:
            buildings.append({'id': key, 'points': points[:-1], 'height': VENUE_ROOFS[key]})
        elif tags.get('building', 'no') not in ('no', 'roof'):
            area = abs(sum(x*v - z*u for (x, z), (u, v) in zip(points, points[1:]))) / 2
            if area < 28:
                continue
            # Remove duplicate vertices introduced by decimetre quantization.
            plan = [q for i, q in enumerate(points[:-1]) if q != points[i + 1]]
            if len(plan) < 3:
                continue
            estimate = 1 + key % 2 if area < 180 else 2 + key % 3
            levels = measurement(tags, 'building:levels', estimate)
            height = measurement(tags, 'height', levels * 3.35)
            item = {'points': plan, 'height': round(min(190, max(2.8, height)), 1)}
            if height >= 30 or any(-650 <= x <= -380 for x, z in plan):
                item['id'] = key
                if 'name' in tags:
                    item['name'] = tags['name']
                if 'building:levels' in tags:
                    item['levels'] = int(levels)
            if key == UPTC_WEST:
                item['forecourt'] = outline(UPTC_PROPERTY)[:-1]
            if key in UPPER_FLOORS:
                item['parts'] = [
                    {'points': outline(ref)[:-1], 'height': float(ways[ref]['tags']['height']),
                     'levels': int(ways[ref]['tags']['building:levels'])}
                    for ref in UPPER_FLOORS[key]
                ]
            buildings.append(item)
        elif len(points) >= 4:
            (groves if woodland else clearings).append(points[:-1])
    data = {'retrieved': args.retrieved.isoformat(), 'source': 'https://www.openstreetmap.org/',
            'attribution': campus['attribution'], 'license': campus['license'],
            'origin': origin, 'metersPerDegree': campus['metersPerDegree'],
            'river': river, 'streets': streets, 'footbridges': footbridges,
            'groves': groves, 'clearings': clearings, 'trees': list(trees.values()),
            'buildings': buildings}
    write_json(DATA_DIRECTORY / 'ateneo-surroundings.json', data)
    print(f'Wrote {len(buildings)} buildings, {len(streets)} streets and {len(river)} bank vertices')


if __name__ == '__main__':
    main()
