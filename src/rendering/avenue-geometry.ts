import * as THREE from 'three';
import type { MapPoint } from '../flight/simulation';
import type { facadeFrame, Vertex } from '../maps/building-geometry';
import { WINDOW_GRID, type Frontage } from './avenue-finishes';
import type { SignStyle } from './campus-facades';

// Solid paint uses U = -1, leaving V available for the lightbox intensity.
// Only the front face emits, even on projecting signs with painted returns.
export const backlit = (color: string, intensity: number) => ({ color, intensity });
type Finish = string | ReturnType<typeof backlit>;

interface Sign {
  text: string;
  width: number;
  height: number;
  position: Vertex;
  yaw: number;
  style?: SignStyle;
}

// All avenue models share one indexed buffer per section, one set of
// storefront atlases, and the same world-space wall coordinates.
export function avenueBatch() {
  const positions: number[] = [],
    colors: number[] = [],
    uv: number[] = [],
    indices: number[] = [];
  const signs: Sign[] = [];
  const panels: Frontage[] = [];
  const shade = new THREE.Color();
  function vertex(p: Vertex, u = -1, v = 0) {
    positions.push(...p);
    colors.push(shade.r, shade.g, shade.b);
    uv.push(u, v);
  }
  function quad(a: Vertex, b: Vertex, c: Vertex, d: Vertex, color: Finish, bays = 0, floors = 0) {
    shade.set(typeof color === 'string' ? color : color.color);
    const start = positions.length / 3;
    if (bays && !floors) {
      // Give each ribbon its own range so the blind pattern stays
      // constant across a pane, even on floors of different heights.
      const row = 2 * Math.floor(a[1]);
      vertex(a, -2, row);
      vertex(b, -2 - bays, row);
      vertex(c, -2 - bays, row + 1);
      vertex(d, -2, row + 1);
    } else if (bays) {
      vertex(a, 0, 0);
      vertex(b, bays / WINDOW_GRID, 0);
      vertex(c, bays / WINDOW_GRID, floors / WINDOW_GRID);
      vertex(d, 0, floors / WINDOW_GRID);
    } else {
      const light = typeof color === 'string' ? 0 : color.intensity;
      vertex(a, -1, light);
      vertex(b, -1, light);
      vertex(c, -1, light);
      vertex(d, -1, light);
    }
    indices.push(start, start + 1, start + 2, start, start + 2, start + 3);
  }

  function triangle(a: Vertex, b: Vertex, c: Vertex, color: Finish) {
    const start = positions.length / 3;
    shade.set(typeof color === 'string' ? color : color.color);
    const light = typeof color === 'string' ? 0 : color.intensity;
    vertex(a, -1, light);
    vertex(b, -1, light);
    vertex(c, -1, light);
    indices.push(start, start + 1, start + 2);
  }
  function cap(plan: MapPoint[], y: number, color: string, under = false) {
    const faces = THREE.ShapeUtils.triangulateShape(
      plan.map((p) => new THREE.Vector2(...p)),
      [],
    );
    const start = positions.length / 3;
    shade.set(color);
    for (const [x, z] of plan) vertex([x, y, z]);
    for (const [a, b, c] of faces)
      indices.push(start + a, start + (under ? b : c), start + (under ? c : b));
  }

  // Horizontal distances run left to right. Positive offsets point out
  // from the facade, with zero on the collision footprint.
  function wall(frame: ReturnType<typeof facadeFrame>) {
    const { span, yaw } = frame;
    const left = -span / 2,
      right = span / 2;
    const at = (x: number, y: number, d = 0) => frame.vertex(x, y, -d);
    const face = (
      x: number,
      y: number,
      w: number,
      h: number,
      color: Finish,
      d = 0,
      bays = 0,
      n = 0,
    ) => {
      quad(at(x, y, d), at(x + w, y, d), at(x + w, y + h, d), at(x, y + h, d), color, bays, n);
    };
    // Open backs lie against the facade. Return the four exposed sides.
    const box = (
      x: number,
      y: number,
      w: number,
      h: number,
      depth: number,
      finish: Finish,
      back: number,
    ) => {
      const color = typeof finish === 'string' ? finish : finish.color;
      if (back !== 0)
        quad(at(x + w, y, back), at(x, y, back), at(x, y + h, back), at(x + w, y + h, back), color);
      face(x, y, w, h, finish, depth);
      const X = x + w,
        Y = y + h;
      quad(at(x, y, back), at(x, y, depth), at(x, Y, depth), at(x, Y, back), color);
      quad(at(X, y, depth), at(X, y, back), at(X, Y, back), at(X, Y, depth), color);
      quad(at(x, Y, depth), at(X, Y, depth), at(X, Y, back), at(x, Y, back), color);
      quad(at(x, y, back), at(X, y, back), at(X, y, depth), at(x, y, depth), color);
    };
    const relief = (x: number, y: number, w: number, h: number, depth: number, color: Finish) =>
      box(x, y, w, h, depth, color, 0);
    const sign = (
      text: string,
      y: number,
      w: number,
      h: number,
      d: number,
      x = 0,
      style?: SignStyle,
    ) => {
      signs.push({
        text,
        position: at(x, y, d),
        style,
        width: Math.min(w, span * 0.92),
        height: h,
        yaw,
      });
    };
    const display = (
      finish: Frontage['finish'],
      tile: number,
      x: number,
      y: number,
      w: number,
      h: number,
      d: number,
      mirror = false,
    ) => {
      panels.push({
        finish,
        tile,
        mirror,
        corners: [at(x, y, d), at(x + w, y, d), at(x + w, y + h, d), at(x, y + h, d)],
      });
    };

    const band = (y: number, h: number, d: number, color: string) =>
      relief(left, y, span, h, d, color);
    return { span, left, right, yaw, at, face, box, relief, sign, display, band };
  }
  function finish() {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    return { geometry, signs, panels };
  }

  return { triangle, quad, cap, wall, finish };
}

export type AvenueBatch = ReturnType<typeof avenueBatch>;
export type Wall = ReturnType<AvenueBatch['wall']>;
