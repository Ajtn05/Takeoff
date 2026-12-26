import * as THREE from 'three';
import type { TrainingEnvironment } from './training-environment';
import { lampLens } from './night-lighting';
import { parkLandscape } from './park-landscape';
import { campusTextures } from './campus-textures';
import { buildCourses } from './practice-scene';

export function buildPark(environment: TrainingEnvironment): void {
  parkLandscape(environment);
  const pavement = campusTextures.concrete ? '#b6b1a2' : '#cdc9bb';
  const walls = campusTextures.plaster ? '#e6e3d9' : '#e9dfcb';
  environment.box([13, 0.06, 47], pavement, [0, -0.03, -7]);
  environment.box([51, 0.05, 6], pavement, [0, -0.028, 3]);
  environment.box([10, 7, 12], walls, [-14, 3.5, -13]);
  environment.box([10.4, 0.3, 12.4], '#616970', [-14, 7.15, -13]);
  environment.box([10.9, 0.16, 12.9], '#3a4248', [-14, 6.4, -13]);
  for (let i = 0; i < 5; i++) {
    const z = -17.7 + i * 2.3;
    const pane = environment.box([0.06, 4.8, 1.92], '#557079', [-8.96, 3.55, z]);
    const uv = pane.geometry.getAttribute('uv');
    for (let j = 0; j < uv.count; j++) uv.setX(j, uv.getX(j) + 7 + i);
    environment.box([0.2, 0.11, 2.04], '#958477', [-8.9, 1.1, z]);
    environment.box([0.2, 5.24, 0.1], '#88654b', [-8.9, 3.7, z + 1.1]);
  }
  for (let i = 0; i < 15; i++) {
    environment.box([0.14, 6.3, 0.17], '#9a6847', [-9.3 - 0.24 * i, 3.15, -6.94]);
  }
  environment.box([4, 0.4, 2], pavement, [-6.5, 0.2, -13]);
  // Downlights beneath the gallery eaves wash the steps and the entrance.
  for (const z of [-17, -9]) {
    const lens = environment.box([0.38, 0.045, 0.62], '#ffefd9', [-8.75, 6.3, z]);
    lampLens(lens, '#ffdfac');
    const light = new THREE.PointLight('#ffd499', 48, 12);
    light.position.set(-8.38, 5.96, z);
    environment.group.add(light);
  }
  environment.subject.position.set(0, 0, -13);
  environment.group.add(environment.subject);
  environment.mesh(
    new THREE.CylinderGeometry(1.25, 1.4, 0.35, 24),
    '#d8d3bd',
    [0, 0.23, 0],
    environment.subject,
  );
  environment.mesh(
    new THREE.CylinderGeometry(0.7, 0.95, 2.3, 12),
    '#c5b8a4',
    [0, 1.5, 0],
    environment.subject,
  );
  const sculpture = environment.mesh(
    new THREE.TorusKnotGeometry(0.78, 0.22, 64, 8),
    '#d86c3b',
    [0, 3.65, 0],
    environment.subject,
  );
  sculpture.rotation.x = 0.3;
  // Flush uplights stay clear of the flight path and light both sides of the sculpture.
  for (const side of [-1, 1]) {
    const x = side * 1.48,
      z = -13 + side * 1.62;
    const lens = environment.mesh(new THREE.CylinderGeometry(0.135, 0.16, 0.018, 20), '#ecdfcd', [
      x,
      0.01,
      z,
    ]);
    lampLens(lens, '#ffdfa4');
    const spot = new THREE.SpotLight('#ffcc88', 33, 8, 0.57, 0.8);
    spot.position.set(x, 0.09, z);
    spot.target.position.set(0, 3.2, -13);
    environment.group.add(spot, spot.target);
  }
  environment.box([7, 0.05, 195], pavement, [35, -0.025, 0]);
  environment.box([210, 0.05, 6], pavement, [0, -0.026, -35]);
  for (const [x, z, w, h, d] of [
    [-70, -53, 26, 12, 18],
    [64, -65, 24, 9, 20],
    [58, 62, 20, 8, 16],
  ]) {
    environment.box([w, h, d], walls, [x, h / 2, z]);
    environment.box([w + 0.4, 0.2, d + 0.4], '#777d72', [x, h + 0.1, z]);
  }
  const grid = new THREE.GridHelper(240, 60, '#829790', '#94a99b');
  grid.position.y = 0.075;
  grid.layers.set(2);
  environment.group.add(grid);
  for (const [x, z] of [
    [-4, -5],
    [5, -22],
    [20, 5],
  ]) {
    const strip = environment.box([1.42, 0.032, 0.06], '#fff2d8', [x, 0.735, z + 0.21]);
    lampLens(strip, '#ffd69c', 1.4);
    const light = new THREE.PointLight('#ffc478', 2.8, 4.5);
    light.position.set(x, 0.6, z + 0.22);
    environment.group.add(light);
    for (let i = 0; i < 5; i++) {
      environment.box([2.3, 0.09, 0.115], '#b47646', [x, 0.8, z - 0.26 + i * 0.13]);
      if (i < 2) environment.box([2.3, 0.14, 0.06], '#b47646', [x, 1.05 + i * 0.16, z - 0.32]);
    }
    for (const side of [-1, 1])
      environment.box([0.07, 0.55, 0.06], '#414950', [x + 0.8 * side, 1, z - 0.37]);
    environment.box([0.15, 0.8, 0.5], '#626b61', [x - 0.8, 0.4, z]);
    environment.box([0.15, 0.8, 0.5], '#626b61', [x + 0.8, 0.4, z]);
  }
  buildCourses(environment);
  environment.batchStaticMeshes(environment.group);
  environment.batchStaticMeshes(environment.subject);
}
