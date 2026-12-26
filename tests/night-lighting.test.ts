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
  const light = new THREE.SpotLight('#ffdfae', 30);
  group.add(new THREE.Mesh(new THREE.BoxGeometry(), lamp), light);
  lighting.collect(group);
  for (const glow of [0, 0.4, 1, 0.5, 0]) {
    lighting.update(glow);
    assert.equal(lamp.emissiveIntensity, glow * 2);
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
    surroundings: { buildings: [] },
    trees: [],
    fixtures: {
      poles: [
        { point: [0, 0], yaw: Math.PI / 2, height: 6, type: 'avenue' },
        { point: [200, 0], yaw: 0, height: 22.5, type: 'stadium' },
      ],
    },
  } as unknown as TrainingMap;
  const { texture } = groundShade(map, new THREE.Group(), true);
  const { data, width } = texture.image;
  const sample = (x: number, z: number, channel: number) =>
    data[((width / 2 + z) * width + width / 2 + x) * 4 + channel];
  assert.ok(sample(3, 0, 2) > sample(-3, 0, 2));
  assert.equal(sample(3, 0, 3), 0);
  assert.ok(sample(200, 30, 3) > sample(200, 0, 3));
  assert.equal(sample(200, 30, 2), 0);
  assert.equal(sample(200, -70, 3), 0);
  texture.dispose();
});
