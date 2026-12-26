import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  TIME_OF_DAY_PRESETS,
  TIME_OF_DAY_STORAGE_KEY,
  clockHours,
  dayPhaseForHours,
  defaultDayNightConfig,
  evaluateDayNight,
  formatTimeOfDay,
  hoursFromMinutes,
  minutesFromHours,
  normalizeHours,
  parseDayNightConfig,
  resolveDayNightHours,
  type DayNightState,
} from '../src/rendering/day-night';

function closeTo(actual: number, expected: number, epsilon: number, message?: string) {
  assert.ok(
    Math.abs(actual - expected) <= epsilon,
    message ?? `expected ${actual} to be within ${epsilon} of ${expected}`,
  );
}

function assertFiniteState(state: DayNightState) {
  for (const key of [
    'hours',
    'minutes',
    'sunElevation',
    'dayFactor',
    'twilightFactor',
    'nightGlow',
    'starIntensity',
    'moonVisible',
    'sunIntensity',
    'campusSunIntensity',
    'hemiIntensity',
    'campusEnvironmentIntensity',
    'exposure',
  ] as const) {
    assert.ok(Number.isFinite(state[key]), `${key} must be finite at ${state.hours}h`);
  }
  for (const key of ['sunDirection', 'moonDirection', 'lightDirection'] as const) {
    for (const component of [state[key].x, state[key].y, state[key].z]) {
      assert.ok(Number.isFinite(component), `${key} must be finite at ${state.hours}h`);
    }
  }
  for (const key of [
    'sunColor',
    'hemiSkyColor',
    'hemiGroundColor',
    'skyZenithColor',
    'skyHorizonColor',
    'skySunGlowColor',
    'cloudLitColor',
    'cloudShadowColor',
    'fogColor',
    'campusFogColor',
    'campusReflectionTint',
    'clearColor',
  ] as const) {
    for (const component of [state[key].r, state[key].g, state[key].b]) {
      assert.ok(Number.isFinite(component), `${key} must be finite at ${state.hours}h`);
    }
  }
}

function luminance(color: THREE.Color): number {
  return 0.2126 * color.r + 0.7152 * color.g + 0.0722 * color.b;
}

test('time helpers normalize, convert, and format hours cleanly', () => {
  assert.equal(TIME_OF_DAY_STORAGE_KEY, 'trainer-time-of-day');
  assert.equal(normalizeHours(0), 0);
  assert.equal(normalizeHours(24), 0);
  assert.equal(normalizeHours(48), 0);
  assert.equal(normalizeHours(25.5), 1.5);
  assert.equal(normalizeHours(-1.5), 22.5);
  assert.equal(normalizeHours(-24), 0);
  assert.equal(normalizeHours(Number.NaN), 12);
  assert.equal(normalizeHours(Number.POSITIVE_INFINITY), 12);
  assert.equal(normalizeHours(Number.NEGATIVE_INFINITY), 12);

  const date = new Date(2026, 0, 1, 14, 30, 15);
  closeTo(clockHours(date), 14 + 30 / 60 + 15 / 3600, 1e-12);
  closeTo(clockHours(new Date(2026, 0, 1, 0, 0, 0)), 0, 1e-12);

  assert.equal(hoursFromMinutes(90), 1.5);
  assert.equal(hoursFromMinutes(-30), 23.5);
  assert.equal(hoursFromMinutes(1440), 0);
  assert.equal(hoursFromMinutes(1500), 1);

  assert.equal(minutesFromHours(22.4167), 1345);
  assert.equal(minutesFromHours(24), 0);
  assert.equal(minutesFromHours(23.99), 1439);
  assert.equal(minutesFromHours(-0.5), 1410);
  assert.equal(minutesFromHours(Number.NaN), 720);

  assert.equal(formatTimeOfDay(0), '00:00');
  assert.equal(formatTimeOfDay(6), '06:00');
  assert.equal(formatTimeOfDay(12.5), '12:30');
  assert.equal(formatTimeOfDay(22.4167), '22:25');
  assert.equal(formatTimeOfDay(23.99), '23:59');
  assert.equal(formatTimeOfDay(24), '00:00');
  assert.equal(formatTimeOfDay(-1), '23:00');
  assert.equal(formatTimeOfDay(Number.NaN), '12:00');
});

test('day phases cover every boundary across the 24-hour clock', () => {
  const cases: [number, string, string][] = [
    [0, 'night', 'Night'],
    [4.74, 'night', 'Night'],
    [4.75, 'dawn', 'Dawn'],
    [5.74, 'dawn', 'Dawn'],
    [5.75, 'sunrise', 'Sunrise'],
    [6.99, 'sunrise', 'Sunrise'],
    [7, 'morning', 'Morning'],
    [10.99, 'morning', 'Morning'],
    [11, 'midday', 'Midday'],
    [14.49, 'midday', 'Midday'],
    [14.5, 'afternoon', 'Afternoon'],
    [17.24, 'afternoon', 'Afternoon'],
    [17.25, 'sunset', 'Sunset'],
    [18.49, 'sunset', 'Sunset'],
    [18.5, 'dusk', 'Dusk'],
    [19.74, 'dusk', 'Dusk'],
    [19.75, 'night', 'Night'],
    [23.99, 'night', 'Night'],
  ];
  for (const [hours, phase, label] of cases) {
    assert.deepEqual(dayPhaseForHours(hours), { phase, label });
  }
  assert.deepEqual(dayPhaseForHours(24), { phase: 'night', label: 'Night' });
  assert.deepEqual(dayPhaseForHours(30), { phase: 'sunrise', label: 'Sunrise' });
  assert.deepEqual(dayPhaseForHours(-2), { phase: 'night', label: 'Night' });
});

test('config defaults, presets, and JSON persistence are robust', () => {
  assert.deepEqual(TIME_OF_DAY_PRESETS, [
    { id: 'dawn', label: 'Dawn', hours: 6 },
    { id: 'noon', label: 'Noon', hours: 12 },
    { id: 'sunset', label: 'Sunset', hours: 18 },
    { id: 'night', label: 'Night', hours: 22 },
  ]);

  const date = new Date(2026, 0, 1, 14, 30, 0);
  const clock = clockHours(date);
  assert.deepEqual(defaultDayNightConfig(date), { mode: 'clock', hours: clock });
  assert.deepEqual(parseDayNightConfig(null, date), { mode: 'clock', hours: clock });
  assert.deepEqual(parseDayNightConfig('', date), { mode: 'clock', hours: clock });
  assert.deepEqual(parseDayNightConfig('{broken', date), { mode: 'clock', hours: clock });
  assert.deepEqual(parseDayNightConfig('null', date), { mode: 'clock', hours: clock });
  assert.deepEqual(parseDayNightConfig('{}', date), { mode: 'clock', hours: clock });
  assert.deepEqual(parseDayNightConfig('{"mode":"other","hours":5}', date), {
    mode: 'clock',
    hours: clock,
  });
  assert.deepEqual(parseDayNightConfig('{"mode":"clock","hours":1}', date), {
    mode: 'clock',
    hours: clock,
  });
  assert.deepEqual(parseDayNightConfig('{"mode":"custom","hours":30}', date), {
    mode: 'custom',
    hours: 6,
  });
  assert.deepEqual(parseDayNightConfig('{"mode":"custom","hours":-3}', date), {
    mode: 'custom',
    hours: 21,
  });
  assert.deepEqual(parseDayNightConfig('{"mode":"custom","hours":22.5}', date), {
    mode: 'custom',
    hours: 22.5,
  });
  assert.deepEqual(parseDayNightConfig('{"mode":"custom","hours":"22"}', date), {
    mode: 'clock',
    hours: clock,
  });

  assert.equal(resolveDayNightHours({ mode: 'clock', hours: 3 }, date), clock);
  assert.equal(resolveDayNightHours({ mode: 'custom', hours: 26 }, date), 2);
  assert.equal(resolveDayNightHours({ mode: 'custom', hours: -1 }, date), 23);
});

test('evaluateDayNight stays finite and normalized across all 24 hours', () => {
  for (let quarter = 0; quarter < 96; quarter++) {
    const hours = quarter / 4;
    const state = evaluateDayNight(hours);
    assertFiniteState(state);
    closeTo(state.hours, hours, 1e-12);
    const phase = dayPhaseForHours(hours);
    assert.equal(state.phase, phase.phase);
    assert.equal(state.phaseLabel, phase.label);
    for (const direction of [state.sunDirection, state.moonDirection, state.lightDirection]) {
      closeTo(direction.length(), 1, 1e-9, `unit direction at ${hours}h`);
    }
    assert.ok(state.lightDirection.y >= 0.22, `light elevation at ${hours}h`);
    for (const factor of [
      state.dayFactor,
      state.twilightFactor,
      state.nightGlow,
      state.starIntensity,
      state.moonVisible,
    ]) {
      assert.ok(factor >= 0 && factor <= 1, `factor in [0, 1] at ${hours}h`);
    }
    for (const key of [
      'sunColor',
      'hemiSkyColor',
      'hemiGroundColor',
      'skyZenithColor',
      'skyHorizonColor',
      'skySunGlowColor',
      'cloudLitColor',
      'cloudShadowColor',
      'fogColor',
      'campusFogColor',
      'campusReflectionTint',
      'clearColor',
    ] as const) {
      const color = state[key];
      for (const channel of [color.r, color.g, color.b]) {
        assert.ok(channel >= 0 && channel <= 1.000001, `${key} channel range at ${hours}h`);
      }
    }
  }
});

test('the 24-hour cycle wraps seamlessly across midnight', () => {
  const before = evaluateDayNight(23.99);
  const after = evaluateDayNight(0.01);
  closeTo(before.dayFactor, after.dayFactor, 1e-9);
  closeTo(before.twilightFactor, after.twilightFactor, 1e-9);
  closeTo(before.nightGlow, after.nightGlow, 1e-9);
  closeTo(before.starIntensity, after.starIntensity, 1e-9);
  closeTo(before.moonVisible, after.moonVisible, 1e-9);
  closeTo(before.sunIntensity, after.sunIntensity, 1e-9);
  closeTo(before.campusSunIntensity, after.campusSunIntensity, 1e-9);
  closeTo(before.hemiIntensity, after.hemiIntensity, 1e-9);
  closeTo(before.exposure, after.exposure, 1e-9);
  assert.ok(before.sunDirection.distanceTo(after.sunDirection) < 0.01);
  assert.ok(before.moonDirection.distanceTo(after.moonDirection) < 0.01);
  assert.ok(before.lightDirection.distanceTo(after.lightDirection) < 0.01);
  for (const key of [
    'sunColor',
    'hemiSkyColor',
    'hemiGroundColor',
    'skyZenithColor',
    'skyHorizonColor',
    'skySunGlowColor',
    'cloudLitColor',
    'cloudShadowColor',
    'fogColor',
    'campusFogColor',
    'campusReflectionTint',
    'clearColor',
  ] as const) {
    assert.ok(before[key].getHexString() === after[key].getHexString(), `${key} wraps`);
  }

  let previous = evaluateDayNight(0);
  for (let quarter = 1; quarter <= 96; quarter++) {
    const next = evaluateDayNight(quarter / 4);
    assert.ok(Math.abs(next.dayFactor - previous.dayFactor) < 0.25);
    assert.ok(Math.abs(next.nightGlow - previous.nightGlow) < 0.3);
    assert.ok(Math.abs(next.starIntensity - previous.starIntensity) < 0.35);
    previous = next;
  }
});

test('midday and midnight lighting, stars, and night glow differ decisively', () => {
  const noon = evaluateDayNight(12);
  const midnight = evaluateDayNight(0);

  assert.ok(noon.dayFactor > 0.95);
  assert.ok(noon.twilightFactor < 1e-6);
  assert.ok(noon.nightGlow < 1e-6);
  assert.ok(noon.starIntensity < 1e-6);
  assert.ok(noon.moonVisible < 1e-6);
  assert.ok(noon.sunIntensity > 2.2);
  assert.ok(noon.campusSunIntensity > 3);
  assert.ok(noon.hemiIntensity > 1.3);
  assert.ok(noon.campusEnvironmentIntensity > 0.5);
  assert.ok(noon.exposure >= 0.99);
  closeTo(noon.campusReflectionTint.r, 0.79, 0.01);
  closeTo(noon.campusReflectionTint.g, 0.9, 0.01);
  closeTo(noon.campusReflectionTint.b, 1.0, 0.01);

  assert.ok(midnight.dayFactor < 0.05);
  assert.ok(midnight.nightGlow > 0.95);
  assert.ok(midnight.starIntensity > 0.95);
  assert.ok(midnight.moonVisible > 0.95);
  assert.ok(midnight.sunIntensity < 0.8);
  closeTo(midnight.sunIntensity, 0.42, 0.02);
  closeTo(midnight.campusSunIntensity, 0.48, 0.03);
  assert.ok(midnight.hemiIntensity < 0.7);
  assert.ok(midnight.campusEnvironmentIntensity <= 0.2);
  assert.ok(midnight.exposure < 0.98);

  assert.ok(midnight.sunColor.b > midnight.sunColor.r, 'night light is cool');
  assert.ok(luminance(midnight.skyZenithColor) < luminance(noon.skyZenithColor) * 0.25);
  assert.ok(luminance(midnight.fogColor) < luminance(noon.fogColor) * 0.25);
  assert.ok(luminance(midnight.campusFogColor) < luminance(noon.campusFogColor) * 0.25);
  assert.ok(luminance(midnight.clearColor) < luminance(noon.clearColor));
  assert.ok(luminance(midnight.campusReflectionTint) < luminance(noon.campusReflectionTint));
  assert.ok(midnight.campusReflectionTint.b > midnight.campusReflectionTint.r);
  assert.ok(midnight.skyHorizonColor.b > midnight.skyHorizonColor.r);

  assert.ok(noon.sunDirection.y > 0.9);
  assert.ok(noon.moonDirection.y < -0.9);
  assert.ok(midnight.sunDirection.y < -0.9);
  assert.ok(midnight.moonDirection.y > 0.9);
});

test('the sun rises east, passes overhead south, and sets west; the moon arcs overnight', () => {
  const sunrise = evaluateDayNight(6);
  const noon = evaluateDayNight(12);
  const sunset = evaluateDayNight(18);

  assert.ok(sunrise.sunDirection.x > 0.99);
  closeTo(sunrise.sunDirection.y, 0, 1e-6);
  assert.ok(noon.sunDirection.y > 0.9);
  assert.ok(noon.sunDirection.z > 0.1, 'noon sun sits slightly south (+Z)');
  assert.ok(sunset.sunDirection.x < -0.99);
  closeTo(sunset.sunDirection.y, 0, 1e-6);
  assert.ok(evaluateDayNight(8).sunDirection.x > 0.5);
  assert.ok(evaluateDayNight(16).sunDirection.x < -0.5);

  const midnightMoon = evaluateDayNight(0).moonDirection;
  assert.ok(midnightMoon.y > 0.9);
  assert.ok(evaluateDayNight(20).moonDirection.x > 0.5);
  assert.ok(evaluateDayNight(4).moonDirection.x < -0.5);
  assert.ok(sunrise.moonDirection.x < -0.99);
  assert.ok(sunset.moonDirection.x > 0.99);

  const noonLight = evaluateDayNight(12).lightDirection;
  assert.ok(noonLight.distanceTo(noon.sunDirection) < 1e-9);
  const midnightState = evaluateDayNight(0);
  assert.ok(midnightState.lightDirection.distanceTo(midnightState.moonDirection) < 1e-9);
  const risingMoon = evaluateDayNight(19);
  const moonHorizontal = Math.hypot(risingMoon.moonDirection.x, risingMoon.moonDirection.z);
  const lightHorizontal = Math.hypot(risingMoon.lightDirection.x, risingMoon.lightDirection.z);
  const azimuthAlignment =
    (risingMoon.lightDirection.x * risingMoon.moonDirection.x +
      risingMoon.lightDirection.z * risingMoon.moonDirection.z) /
    (moonHorizontal * lightHorizontal);
  assert.ok(azimuthAlignment > 0.999, 'moonlight direction keeps the moon azimuth');
  closeTo(risingMoon.lightDirection.y, 0.25, 1e-9);
});

test('sunrise and sunset are warm with strong twilight', () => {
  for (const hours of [5.75, 6, 6.25, 17.75, 18, 18.25, 18.5]) {
    const state = evaluateDayNight(hours);
    assert.ok(state.twilightFactor > 0.3, `twilight at ${hours}h`);
    for (const key of [
      'sunColor',
      'skyHorizonColor',
      'skySunGlowColor',
      'cloudLitColor',
      'fogColor',
      'campusFogColor',
    ] as const) {
      const color = state[key];
      assert.ok(color.r > color.b, `${key} should be warm at ${hours}h`);
    }
  }
  const noon = evaluateDayNight(12);
  assert.ok(noon.twilightFactor < 1e-6);
  assert.ok(noon.skyHorizonColor.b > noon.skyHorizonColor.r);
});

test('direct shadows fade before changing direction at dawn and dusk', () => {
  let handoffs = 0;
  let last = evaluateDayNight(0);
  for (let minute = 1; minute <= 1440; minute++) {
    const state = evaluateDayNight(minute / 60);
    if (state.lightDirection.dot(last.lightDirection) < 0) {
      handoffs++;
      for (const sample of [last, state]) {
        assert.ok(sample.sunIntensity < 0.005);
        assert.ok(sample.campusSunIntensity < 0.005);
        assert.ok(sample.hemiIntensity > 0.9);
      }
    }
    last = state;
  }
  assert.equal(handoffs, 2);
  assert.ok(evaluateDayNight(19).sunIntensity < evaluateDayNight(22).sunIntensity);
});
