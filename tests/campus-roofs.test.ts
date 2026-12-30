import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as THREE from 'three';
import { pointInPolygon } from '../src/flight/simulation';
import { block, foldedRoof } from '../src/maps/campus-architecture';
import { buildingParts, roofHeight } from '../src/maps/landmarks';
import type { CampusData } from '../src/maps/maps';
import { ridgeCaps, roofGeometry, solarArray } from '../src/rendering/campus-roofs';

test('sheet metal follows the pitch of an oblique hall and its cap stays on the ridge', () => {
  const part = foldedRoof(
    block(
      [
        [0, 0],
        [24, 18],
        [18, 26],
        [-6, 8],
      ],
      'school',
      2,
      7,
    ),
    2,
    0,
  );
  const roof = roofGeometry(part);
  const pos = roof.getAttribute('position'),
    uv = roof.getAttribute('uv');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i),
      z = pos.getZ(i);
    assert.ok(Math.abs(Math.abs(uv.getX(i)) - (0.8 * x + 0.6 * z)) < 0.0001);
    assert.ok(Math.abs(pos.getY(i) - roofHeight(part, x, z)) < 0.0001);
  }
  let capVertices = 0;
  ridgeCaps(part, 0, (geometry) => {
    const vertices = geometry.getAttribute('position');
    capVertices += vertices.count;
    for (let i = 0; i < vertices.count; i++) {
      const height = roofHeight(part, vertices.getX(i), vertices.getZ(i));
      const clearance = vertices.getY(i) - height;
      assert.ok(height >= part.height - 0.1);
      assert.ok(clearance > 0 && clearance < 0.1);
    }
    return new THREE.Mesh(geometry);
  });
  assert.ok(capVertices > 0);
});

test('campus photovoltaic modules face outward and fit the mapped roof slopes and terraces', () => {
  const data: CampusData = JSON.parse(
    readFileSync(new URL('../public/data/ateneo-campus.json', import.meta.url), 'utf8'),
  );
  for (const id of [25766537, 25766555, 568930822]) {
    const feature = data.features.find((f) => f.id === id)!;
    const part = buildingParts(feature).find((p) => p.solar || p.kind === 'innovation')!;
    let modules = 0;
    solarArray(part, 0, (geometry) => {
      const pos = geometry.getAttribute('position'),
        normal = geometry.getAttribute('normal');
      modules += pos.count / 4;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i),
          z = pos.getZ(i);
        const clearance = pos.getY(i) - roofHeight(part, x, z);
        assert.ok(pointInPolygon(x, z, part.points), feature.name);
        assert.ok(clearance > 0 && clearance < (part.solar ? 0.1 : 0.25));
        assert.ok(normal.getY(i) > 0.9);
        if (i % 4 === 0) {
          const width = Math.hypot(x - pos.getX(i + 1), z - pos.getZ(i + 1));
          assert.ok(Math.abs(width - 2) < 0.001);
        }
      }
      return new THREE.Mesh(geometry);
    });
    assert.ok(modules > 0, feature.name);
  }
});
