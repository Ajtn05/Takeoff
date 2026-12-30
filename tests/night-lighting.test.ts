import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { NightLighting, nightEmission } from '../src/rendering/night-lighting';
import { groundShade } from '../src/rendering/campus-shade';
import type { TrainingMap } from '../src/maps/core';

test('night sources fade together, reset by day, and release the previous map', () => {
  const lighting = new NightLighting();
  const group = new THREE.Group();
  const lamp = new THREE.MeshLambertMaterial();
  nightEmission(lamp, '#ffdfae', 2);
  const interior = new THREE.MeshStandardMaterial();
  nightEmission(interior, '#fff1db', 0.55, 0.31);
  group.add(new THREE.Mesh(new THREE.PlaneGeometry(), interior));
  const light = new THREE.SpotLight('#ffdfae', 30);
  group.add(new THREE.Mesh(new THREE.BoxGeometry(), lamp), light);
  lighting.collect(group);
  for (const glow of [0, 0.4, 1, 0.5, 0]) {
    lighting.update(glow);
    assert.equal(lamp.emissiveIntensity, glow * 2);
    assert.equal(lighting.strength.value, glow);
    assert.equal(interior.emissiveIntensity, 0.31 + glow * 0.55);
    assert.equal(light.intensity, glow * 30);
    assert.equal(light.visible, glow > 0);
    assert.equal(lighting.pad.visible, glow > 0);
    assert.equal(lighting.pad.opacity, glow);
  }
  lighting.collect(new THREE.Group());
  lighting.update(1);
  assert.equal(light.intensity, 0);
  assert.equal(lamp.emissiveIntensity, 0);
});

test('campus light pools follow the arms of the street lamps and the aim of the floodlights', () => {
  const map = {
    data: { features: [] },
    surroundings: {
      buildings: [],
      paths: [
        {
          street: {
            points: [
              [1420, 0],
              [1420, 100],
            ],
            width: 12,
            avenue: true,
          },
        },
        {
          street: {
            points: [
              [1480, 0],
              [1480, 100],
            ],
            width: 5,
          },
        },
      ],
    },
    trees: [],
    walks: [
      {
        name: 'Covered walkway',
        roofs: [],
        posts: [
          [60, 0],
          [66, 0],
          [72, 0],
        ],
        clearance: 3.1,
        thickness: 0.3,
        postWidth: 0.24,
      },
    ],
    fixtures: {
      rafters: [],
      poles: [
        { point: [0, 0], yaw: Math.PI / 2, height: 6, type: 'campus' },
        { point: [1417, 26], yaw: Math.PI / 2, height: 10, type: 'avenue' },
        { point: [1478, 23], yaw: Math.PI / 2, height: 6.8, type: 'street' },
        { point: [200, 0], yaw: 0, height: 22.5, type: 'stadium' },
      ],
    },
  } as unknown as TrainingMap;
  const { texture } = groundShade(map, new THREE.Group(), true);
  const { data, width } = texture.image;
  const sample = (x: number, z: number, channel: number) =>
    data[
      (Math.floor((z / 4608 + 0.5) * width) * width +
        Math.floor(((x - 400) / 4608 + 0.5) * width)) *
        4 +
        channel
    ];
  assert.ok(sample(1420, 26, 2) > sample(1480, 23, 2));
  assert.ok(sample(1480, 23, 2) > 0);
  assert.ok(sample(1420, 13, 3) > 0);
  assert.equal(sample(1450, 23, 2), 0);
  assert.equal(sample(1420, 98, 2), 0, 'road geometry alone casts no light');
  assert.ok(sample(1.27, 0, 2) > sample(-3, 0, 2));
  assert.equal(sample(3, 0, 3), 0);
  assert.ok(sample(200, 30, 3) > sample(200, 0, 3));
  assert.equal(sample(200, 30, 2), 0);
  assert.equal(sample(200, -70, 3), 0);
  assert.ok(sample(60, 0, 2) > 0 && sample(60, 0, 3) > 0);
  assert.ok(sample(72, 0, 2) > sample(66, 0, 2));
  texture.dispose();
});
