import * as THREE from 'three';
import type { CampusFeature } from '../maps/maps';
import { COURT_FLOOR, RIM, basketballCourts } from '../maps/basketball';
import { roofHeight, type BuildingPart } from '../maps/building-geometry';
import { beam } from './architectural-detail';
import type { DrawMesh } from './campus-buildings';

const white = '#efead7',
  blue = '#346690',
  steel = '#434d50';

export function sportsDetail(f: CampusFeature, roof: BuildingPart, base: number, draw: DrawMesh) {
  const slab = new THREE.ShapeGeometry(
    new THREE.Shape(f.points.map(([x, z]) => new THREE.Vector2(x, -z))),
  );
  slab.rotateX(-Math.PI / 2);
  const apron = draw(slab, '#aaa89e', [0, base + 0.04, 0]);
  apron.castShadow = false;
  apron.userData.ground = true;
  const floor = base + COURT_FLOOR;
  for (const { frame, width, length, hoops } of basketballCourts(f)) {
    function paint(u: number, d: number, geo: THREE.BufferGeometry, color = white, lift = 0.023) {
      const mark = draw(geo.rotateX(-Math.PI / 2), color, frame.vertex(u, floor + lift, d));
      mark.rotation.y = frame.yaw;
      mark.castShadow = false;
      mark.userData.ground = true;
    }
    const line = (u: number, d: number, w: number, t: number) =>
      paint(u, d, new THREE.PlaneGeometry(w, t));
    const circle = (u: number, r: number, start = 0, sweep = 2 * Math.PI) =>
      paint(u, 0, new THREE.RingGeometry(r - 0.033, r + 0.033, 48, 1, start, sweep));
    paint(0, 0, new THREE.PlaneGeometry(length + 0.83, width + 0.83), '#8c9390', 0);
    line(0, 0, 0.066, width);
    circle(0, 1.8);
    for (const side of [-1, 1]) {
      const end = (side * length) / 2;
      const free = end - side * 5.8;
      line(end, 0, 0.066, width);
      line(0, (side * width) / 2, length, 0.066);
      paint(end - side * 2.9, 0, new THREE.PlaneGeometry(5.8, 4.9), '#597e93', 0.011);
      for (const s of [-1, 1]) line(end - side * 2.9, s * 2.45, 5.8, 0.066);
      line(free, 0, 0.066, 4.9);
      circle(free, 1.8);
      // Join each three-point arc to the short corner lines.
      const radius = 6.75,
        corner = Math.min(6.6, width / 2 - 0.6);
      const angle = Math.asin(corner / radius);
      const run = 1.58 + radius * Math.cos(angle);
      circle(end - side * 1.58, radius, (side > 0 ? Math.PI : 0) - angle, 2 * angle);
      for (const s of [-1, 1]) line(end - (side * run) / 2, s * corner, run, 0.066);
    }
    for (const hoop of hoops) {
      const at = (u: number, y: number, d: number) => hoop.vertex(u, floor + y, d);
      const box = (
        u: number,
        y: number,
        d: number,
        w: number,
        h: number,
        t: number,
        color: string,
      ) => {
        const part = draw(new THREE.BoxGeometry(w, h, t), color, at(u, y, d));
        part.rotation.y = hoop.yaw;
        part.userData.ground = true;
      };
      box(0, 3.46, 0, 1.8, 1.1, 0.078, white);
      box(0, 2.97, -0.006, 1.8, 0.14, 0.105, blue);
      for (const y of [3.09, 3.54]) box(0, y, -0.05, 0.59, 0.048, 0.023, blue);
      for (const s of [-1, 1]) {
        box(s * 0.27, 3.315, -0.05, 0.05, 0.43, 0.023, blue);
        const u = s * 0.56;
        const top = roofHeight(roof, ...hoop.point(u, 0.58)) - COURT_FLOOR - roof.thickness!;
        beam(draw, 0, at(u, 3.31, 0.58), at(u, top, 0.58), 0.085, steel);
        beam(draw, 0, at(u, 3.31, 0.04), at(u, 3.31, 0.58), 0.081, steel);
        beam(draw, 0, at(u, 3.83, 0.04), at(u, 4.54, 0.58), 0.077, steel);
      }
      box(0, RIM, -0.105, 0.14, 0.05, 0.16, '#bf4927');
      const rim = new THREE.TorusGeometry(0.229, 0.014, 5, 24);
      draw(rim.rotateX(Math.PI / 2), '#db491c', at(0, RIM, -0.38));
      for (let i = 0; i < 12; i++) {
        const t = (i * Math.PI) / 6;
        beam(
          draw,
          0,
          at(0.22 * Math.cos(t), RIM, -0.38 + 0.22 * Math.sin(t)),
          at(0.145 * Math.cos(t + 0.45), RIM - 0.41, -0.38 + 0.145 * Math.sin(t + 0.45)),
          0.012,
          white,
        );
      }
    }
  }
}
