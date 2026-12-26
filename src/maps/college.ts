import type { MapPoint } from '../flight/simulation';
import type { CampusFeature } from './maps';
import { rectangle, type BuildingPart, type Facade } from './building-geometry';
import {
  block,
  brick,
  concrete,
  foldedRoof,
  frontFrame,
  ivory,
  portico,
  post,
  red,
} from './campus-architecture';

// Set the ground-floor glazing back behind a real passage. The outer bay
// carries only the upper storeys. The end piers stay in the original wall.
function arcade(hall: BuildingPart, depth: number, bays: number, clear: number) {
  const [edge, title] = hall.sign!,
    frame = frontFrame(hall.points, edge);
  const width = frame.span - 1.4,
    step = width / bays;
  const outer = rectangle(frame, 0, depth / 2, width, depth);
  const [left, right, backRight, backLeft] = outer;
  const forward = frame.local(...hall.points[edge])[0] < 0;
  const points = hall.points.slice();
  points.splice(
    edge + 1,
    0,
    ...(forward ? [left, backLeft, backRight, right] : [right, backRight, backLeft, left]),
  );
  const gallery = block(
    outer,
    hall.kind,
    hall.floors - 1,
    hall.height,
    hall.color,
    hall.roofColor,
    [0, title],
  );
  gallery.underside = clear;
  const posts = Array.from({ length: bays + 1 }, (_, i) =>
    post(frame.point(-width / 2 + i * step, 0.4), clear, 0.45, ivory, frame.yaw),
  );
  return [{ ...hall, points, sign: undefined }, gallery, ...posts];
}

export function collegeParts({ id, points: p }: CampusFeature): BuildingPart[] | undefined {
  const wing = (
    indices: number[],
    kind: Facade,
    floors: number,
    h: number,
    color = ivory,
    roof = red,
    sign?: BuildingPart['sign'],
  ) =>
    block(
      indices.map((i) => p[i]),
      kind,
      floors,
      h,
      color,
      roof,
      sign,
    );
  switch (id) {
    case 568930822: {
      // Three scalloped theater/gallery volumes face Katipunan. The long
      // glazed link spans the drop-off to the rectangular Innovation Wing.
      const lab = wing(
        [24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35],
        'innovation',
        4,
        17.3,
        '#dfdcd2',
        '#d4d2c9',
        [6, 'Areté'],
      );
      const link = wing([23, 24, 35, 36], 'gallery', 1, 8.85, '#486873', '#bac5c6');
      link.underside = 5.2;
      const shell = (nodes: number[], height: number, edge: number, rise: number) =>
        foldedRoof(wing(nodes, 'arts', 3, height, '#d7d3c7', '#f1f0e9'), rise, edge, 1, true);
      const frame = frontFrame(link.points, 0);
      const piers = [-11, 8].map((u) =>
        post(frame.point(u, 2.1), link.underside!, 1, ivory, frame.yaw),
      );
      return [
        lab,
        link,
        ...piers,
        shell([37, 38, 39, 40, 41, 0, 1, 2, 3, 4, 5], 13, 10, 2.9),
        shell([5, 6, 7, 8, 9, 10, 11, 18, 19, 20, 21, 22, 23, 36, 37], 16, 6, 3.1),
        shell([11, 12, 13, 14, 15, 16, 17, 18], 16.5, 7, 4.1),
      ];
    }
    case 160456354: {
      // First Pacific Hall faces west over the parking and Katipunan, while
      // the glazed atrium and wings open east toward the campus court.
      const front = wing([4, 5, 6, 7, 8, 9, 3], 'library', 5, 20.4, '#e6e3d9', '#d4d2c9', [
        4,
        'Rizal Library',
      ]);
      const back = wing([0, 1, 2, 3, 9, 10], 'library', 5, 19.6, '#dedccc', concrete);
      const frame = frontFrame(front.points, 4);
      const tower = block(
        rectangle(frame, -15.75, 3.45, 5.9, 6.9),
        'crown',
        1,
        22.1,
        brick,
        concrete,
      );
      tower.underside = 20.4;
      return [front, back, tower, ...portico(front, 17, 6.9, 4.05, -4.15, 2, brick)];
    }
    case 25766706: {
      const special = wing(
        [0, 1, 2, 7, 8, 9, 10, 11],
        'oldLibrary',
        3,
        11.45,
        '#dbd2ba',
        '#c6c4b8',
        [0, 'Rizal Library · Special Collections'],
      );
      const stacks = wing([2, 3, 4, 5, 6, 7], 'oldLibrary', 3, 12.3, '#dbd2ba', '#c6c4b8');
      return [...arcade(special, 2.7, 4, 3.45), stacks];
    }
    case 25766779: {
      // The lecture hall is oblique to the offices across the entrance court.
      const auditorium = wing([0, 6, 7, 8, 9, 10], 'leong', 3, 13.8, brick, red);
      const stair = wing([0, 1, 5, 6], 'leong', 4, 16.4, ivory, concrete, [
        2,
        'Ricardo & Rosita Leong Hall',
      ]);
      const offices = wing([1, 2, 3, 4, 5], 'leong', 4, 15.6, brick, red);
      return [
        foldedRoof(auditorium, 1.65, 3),
        stair,
        foldedRoof(offices, 1.5, 1),
        ...portico(stair, 12, 4.1, 4.2, 0, 2, brick),
      ];
    }
    case 25766737: {
      const south = wing(
        [0, 1, 2, 3, 4, 5, 15, 16, 17, 18, 19, 20],
        'social',
        3,
        11.85,
        ivory,
        red,
        [0, 'Social Sciences Building'],
      );
      const north = wing([7, 8, 9, 10, 11, 12, 13, 14], 'social', 3, 12.2, ivory, red);
      const link = wing([5, 6, 7, 14, 15], 'gallery', 2, 11.6, ivory, concrete);
      link.underside = 3.65;
      return [
        foldedRoof(south, 1.55, 2),
        foldedRoof(north, 1.65, 4),
        link,
        ...portico(south, 8.4, 3.4, 3.6),
      ];
    }
    case 25766701: {
      const foot = frontFrame(p, 7).point(16.9, 0);
      const tower = wing([0, 1, 2, 3, 4, 5], 'delaCosta', 3, 12.5, brick, concrete, [
        0,
        'Horacio de la Costa Hall',
      ]);
      tower.points.push(foot);
      const west = wing([0, 5, 6, 7], 'delaCosta', 3, 11.45, '#bb6244', '#974748');
      west.points[0] = foot;
      return [foldedRoof(west, 1.65, 1), tower, ...portico(tower, 12.9, 4.9, 3.94, 0, 2, brick)];
    }
    case 25766748:
      return arcade(
        block(p, 'xavier', 2, 8.4, ivory, '#deded5', [8, 'Xavier Hall']),
        2.55,
        7,
        3.85,
      );
    case 25766784:
      return arcade(
        block(p, 'quad', 3, 11.5, '#b3664c', '#e0ddd3', [4, 'Kostka Hall']),
        2.05,
        6,
        3.55,
      );
    case 25766683:
      return arcade(
        block(p, 'quad', 3, 11.5, '#b3664c', '#e0ddd3', [3, 'Berchmans Hall']),
        2.15,
        7,
        3.55,
      );
    case 25849497: {
      const main = wing([0, 1, 2, 3, 4, 5, 6, 7, 8, 13], 'quad', 3, 11.5, '#bc765b', '#924449', [
        4,
        'Bellarmine Hall',
      ]);
      return [
        foldedRoof(main, 1.6, 4),
        wing([8, 9, 10, 11, 12, 13], 'stair', 3, 12.9, brick, concrete),
        ...portico(main, 10.6, 4.2, 3.8),
      ];
    }
    case 25766591: {
      const main = wing([15, 9, 10, 11, 12, 13, 14], 'quad', 3, 11.7, '#b3664c', '#e0ddd3', [
        5,
        'Gonzaga Hall',
      ]);
      const rear = wing([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 15], 'gallery', 3, 12.6, ivory, red);
      return [...arcade(main, 2.7, 16, 3.7), foldedRoof(rear, 1.8, 3)];
    }
    case 25775009: {
      // Split the lower theater from the classroom wing across the full width.
      const mid: MapPoint = [(p[3][0] + p[4][0]) / 2, (p[3][1] + p[4][1]) / 2];
      const front = block([p[1], p[2], p[3], mid], 'faber', 3, 12.4, '#b3664c', '#dbd8cc', [
        1,
        'Faber Hall',
      ]);
      const theater = block([mid, p[4], p[0], p[1]], 'theater', 1, 8.45, ivory, red);
      return [front, foldedRoof(theater, 1.25, 1), ...portico(front, 9.2, 3.3, 3.75)];
    }
    case 25766633: {
      const west = wing([0, 1, 2, 8, 9], 'laboratory', 3, 11.65, ivory, '#8d4544', [
        0,
        'Schmitt Hall',
      ]);
      const east = wing([2, 3, 4, 5, 6, 7, 8], 'laboratory', 3, 12.4, ivory, '#8d4544');
      return [
        foldedRoof(west, 1.4, 0),
        foldedRoof(east, 1.85, 4),
        ...portico(west, 9.1, 3.6, 3.78),
      ];
    }
    case 25766585: {
      const hall = block(p, 'theater', 1, 6.4, '#eadfcf', red, [5, 'Escaler Hall']);
      return [foldedRoof(hall, 1.9, 5), ...portico(hall, 8.5, 2.9, 3.6)];
    }
  }
}
