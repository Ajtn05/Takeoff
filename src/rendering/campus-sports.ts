import * as THREE from 'three';
import type { CampusFeature } from '../maps/maps';
import { COURTS, LS_COURTS, poolFrame } from '../maps/campus-facilities';
import { frontFrame } from '../maps/campus-architecture';
import type { DrawMesh } from './campus-buildings';

// Sports surfaces sit on their own level terraces. Draw the lane ropes
// and painted court markings in one local frame apiece.
export function sportsDetail(f: CampusFeature, base: number, draw: DrawMesh) {
  const court = COURTS.get(f.id);
  const frame = court ? frontFrame(f.points, court[0]) : poolFrame(f.points);
  function paint(u: number, d: number, width: number, depth: number, y: number, color: string) {
    const geo = new THREE.PlaneGeometry(width, depth);
    geo.rotateX(-Math.PI / 2);
    const plane = draw(geo, color, frame.vertex(u, base + y, d));
    plane.rotation.y = frame.yaw;
    plane.castShadow = false;
  }
  if (!court) {
    paint(0, 13, 25.4, 20.3, 0.174, '#267f98');
    for (let i = 0; i < 8; i++) {
      const d = 4.25 + i * 2.5;
      paint(0, d, 24, 0.16, 0.18, '#185476');
      for (const s of [-1, 1]) paint(s * 11.6, d, 0.15, 1, 0.189, '#185476');
      if (i) paint(0, d - 1.25, 25.4, 0.09, 0.193, i === 4 ? '#f3cc62' : '#e2edf1');
    }
    return;
  }
  const white = '#efead7';
  // Two courts per bay at Loyola, one per bay under the shorter roofs.
  const layout: Record<number, number[][]> = {
    [LS_COURTS]: [
      [-14, 14],
      [14, 14],
      [-14, 43],
      [14, 43],
    ],
    107394777: [[0, 12.6]],
    25848758: [
      [-30, 20],
      [0, 20],
      [30, 20],
    ],
    25775192: [[-14, 17]],
  };
  for (const [u, d] of layout[f.id]) {
    paint(u, d, 29, 17, 0.074, '#889290');
    for (const side of [-1, 1]) {
      paint(u + side * 11, d, 5.7, 4.88, 0.083, '#6b8898');
      paint(u + side * 14, d, 0.085, 15, 0.097, white);
      paint(u, d + side * 7.5, 28, 0.085, 0.097, white);
      paint(u + side * 8.16, d, 0.085, 4.88, 0.097, white);
    }
    paint(u, d, 0.085, 15, 0.097, white);
    const ring = new THREE.RingGeometry(1.77, 1.86, 40);
    ring.rotateX(-Math.PI / 2);
    draw(ring, white, frame.vertex(u, base + 0.1, d)).castShadow = false;
  }
}
