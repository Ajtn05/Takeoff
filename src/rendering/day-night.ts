import * as THREE from 'three';

export const TIME_OF_DAY_STORAGE_KEY = 'trainer-time-of-day';
export type TimeOfDayMode = 'clock' | 'custom';
export type DayPhase =
  'night' | 'dawn' | 'sunrise' | 'morning' | 'midday' | 'afternoon' | 'sunset' | 'dusk';

export interface DayNightConfig {
  mode: TimeOfDayMode;
  hours: number;
}

export interface DayNightPreset {
  id: string;
  label: string;
  hours: number;
}

export const TIME_OF_DAY_PRESETS: readonly DayNightPreset[] = [
  { id: 'dawn', label: 'Dawn', hours: 6 },
  { id: 'noon', label: 'Noon', hours: 12 },
  { id: 'sunset', label: 'Sunset', hours: 18 },
  { id: 'night', label: 'Night', hours: 22 },
];

export function normalizeHours(hours: number): number {
  if (!Number.isFinite(hours)) return 12;
  const wrapped = ((hours % 24) + 24) % 24;
  return wrapped >= 24 ? 0 : wrapped;
}

export function clockHours(date = new Date()): number {
  return date.getHours() + date.getMinutes() / 60 + date.getSeconds() / 3600;
}

export function hoursFromMinutes(minutes: number): number {
  return normalizeHours(minutes / 60);
}

export function minutesFromHours(hours: number): number {
  return Math.floor(normalizeHours(hours) * 60) % 1440;
}

export function formatTimeOfDay(hours: number): string {
  const total = minutesFromHours(hours);
  const hh = Math.floor(total / 60);
  const mm = total % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export function dayPhaseForHours(hours: number): { phase: DayPhase; label: string } {
  const h = normalizeHours(hours);
  if (h < 4.75 || h >= 19.75) return { phase: 'night', label: 'Night' };
  if (h < 5.75) return { phase: 'dawn', label: 'Dawn' };
  if (h < 7) return { phase: 'sunrise', label: 'Sunrise' };
  if (h < 11) return { phase: 'morning', label: 'Morning' };
  if (h < 14.5) return { phase: 'midday', label: 'Midday' };
  if (h < 17.25) return { phase: 'afternoon', label: 'Afternoon' };
  if (h < 18.5) return { phase: 'sunset', label: 'Sunset' };
  return { phase: 'dusk', label: 'Dusk' };
}

export function defaultDayNightConfig(date = new Date()): DayNightConfig {
  return { mode: 'clock', hours: clockHours(date) };
}

export function parseDayNightConfig(raw: string | null, date = new Date()): DayNightConfig {
  const fallback = defaultDayNightConfig(date);
  if (!raw) return fallback;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return fallback;
    const record = parsed as Record<string, unknown>;
    if (record.mode === 'clock') return { mode: 'clock', hours: clockHours(date) };
    if (record.mode === 'custom') {
      if (typeof record.hours !== 'number' || !Number.isFinite(record.hours)) return fallback;
      return { mode: 'custom', hours: normalizeHours(record.hours) };
    }
    return fallback;
  } catch {
    return fallback;
  }
}

export function resolveDayNightHours(config: DayNightConfig, date = new Date()): number {
  return config.mode === 'clock' ? clockHours(date) : normalizeHours(config.hours);
}

export interface DayNightState {
  hours: number;
  minutes: number;
  phase: DayPhase;
  phaseLabel: string;
  sunDirection: THREE.Vector3;
  moonDirection: THREE.Vector3;
  lightDirection: THREE.Vector3;
  /** Solar elevation angle in radians (negative below the horizon). */
  sunElevation: number;
  dayFactor: number;
  twilightFactor: number;
  nightGlow: number;
  starIntensity: number;
  moonVisible: number;
  sunColor: THREE.Color;
  sunIntensity: number;
  campusSunIntensity: number;
  hemiSkyColor: THREE.Color;
  hemiGroundColor: THREE.Color;
  hemiIntensity: number;
  skyZenithColor: THREE.Color;
  skyHorizonColor: THREE.Color;
  skySunGlowColor: THREE.Color;
  cloudLitColor: THREE.Color;
  cloudShadowColor: THREE.Color;
  fogColor: THREE.Color;
  campusFogColor: THREE.Color;
  campusReflectionTint: THREE.Color;
  campusEnvironmentIntensity: number;
  clearColor: THREE.Color;
  exposure: number;
}

type Triple = readonly [number, number, number];

interface Palette {
  dayFactor: number;
  twilightFactor: number;
  nightGlow: number;
  starIntensity: number;
  moonVisible: number;
  sunColor: Triple;
  sunIntensity: number;
  campusSunIntensity: number;
  hemiSkyColor: Triple;
  hemiGroundColor: Triple;
  hemiIntensity: number;
  skyZenithColor: Triple;
  skyHorizonColor: Triple;
  skySunGlowColor: Triple;
  cloudLitColor: Triple;
  cloudShadowColor: Triple;
  fogColor: Triple;
  campusFogColor: Triple;
  campusReflectionTint: Triple;
  campusEnvironmentIntensity: number;
  clearColor: Triple;
  exposure: number;
}

interface DayNightKeyframe extends Palette {
  hours: number;
}

function rgb(hex: string): Triple {
  const color = new THREE.Color(hex);
  return [color.r, color.g, color.b];
}

const NIGHT: Palette = {
  dayFactor: 0,
  twilightFactor: 0,
  nightGlow: 1,
  starIntensity: 1,
  moonVisible: 1,
  sunColor: rgb('#b8c8ee'),
  sunIntensity: 0.42,
  campusSunIntensity: 0.48,
  hemiSkyColor: rgb('#7488b4'),
  hemiGroundColor: rgb('#434e69'),
  hemiIntensity: 0.65,
  skyZenithColor: rgb('#050b1c'),
  skyHorizonColor: rgb('#243657'),
  skySunGlowColor: rgb('#30497a'),
  cloudLitColor: rgb('#45577a'),
  cloudShadowColor: rgb('#10192a'),
  fogColor: rgb('#182841'),
  campusFogColor: rgb('#192439'),
  campusReflectionTint: [0.09, 0.14, 0.24],
  campusEnvironmentIntensity: 0.16,
  clearColor: rgb('#050b16'),
  exposure: 0.95,
};

const KEYFRAMES: readonly DayNightKeyframe[] = [
  { hours: 0, ...NIGHT },
  { hours: 4.5, ...NIGHT },
  {
    hours: 5.25,
    dayFactor: 0.02,
    twilightFactor: 0.32,
    nightGlow: 0.9,
    starIntensity: 0.72,
    moonVisible: 0.85,
    sunColor: rgb('#d8c4d0'),
    sunIntensity: 0.46,
    campusSunIntensity: 0.52,
    hemiSkyColor: rgb('#3b4a78'),
    hemiGroundColor: rgb('#171a29'),
    hemiIntensity: 0.62,
    skyZenithColor: rgb('#0d1838'),
    skyHorizonColor: rgb('#a35f70'),
    skySunGlowColor: rgb('#d17f72'),
    cloudLitColor: rgb('#b98a95'),
    cloudShadowColor: rgb('#1e2442'),
    fogColor: rgb('#3d2a38'),
    campusFogColor: rgb('#33232f'),
    campusReflectionTint: [0.46, 0.47, 0.64],
    campusEnvironmentIntensity: 0.2,
    clearColor: rgb('#081020'),
    exposure: 0.96,
  },
  {
    hours: 5.75,
    dayFactor: 0.08,
    twilightFactor: 0.75,
    nightGlow: 0.62,
    starIntensity: 0.38,
    moonVisible: 0.5,
    sunColor: rgb('#e0c4c4'),
    sunIntensity: 0.55,
    campusSunIntensity: 0.62,
    hemiSkyColor: rgb('#7a6a8a'),
    hemiGroundColor: rgb('#2e2533'),
    hemiIntensity: 0.74,
    skyZenithColor: rgb('#22315f'),
    skyHorizonColor: rgb('#e08a64'),
    skySunGlowColor: rgb('#ff9e6b'),
    cloudLitColor: rgb('#f4a882'),
    cloudShadowColor: rgb('#403a5a'),
    fogColor: rgb('#a06d76'),
    campusFogColor: rgb('#8a5e69'),
    campusReflectionTint: [0.7, 0.62, 0.66],
    campusEnvironmentIntensity: 0.28,
    clearColor: rgb('#141b2b'),
    exposure: 0.98,
  },
  {
    hours: 6,
    dayFactor: 0.18,
    twilightFactor: 1,
    nightGlow: 0.35,
    starIntensity: 0.08,
    moonVisible: 0.15,
    sunColor: rgb('#ffb56e'),
    sunIntensity: 0.92,
    campusSunIntensity: 1.05,
    hemiSkyColor: rgb('#f0b18c'),
    hemiGroundColor: rgb('#43352f'),
    hemiIntensity: 0.82,
    skyZenithColor: rgb('#35578f'),
    skyHorizonColor: rgb('#ffb074'),
    skySunGlowColor: rgb('#ffc27a'),
    cloudLitColor: rgb('#ffd0a0'),
    cloudShadowColor: rgb('#7d6478'),
    fogColor: rgb('#e8a988'),
    campusFogColor: rgb('#dba184'),
    campusReflectionTint: [0.86, 0.79, 0.74],
    campusEnvironmentIntensity: 0.36,
    clearColor: rgb('#172533'),
    exposure: 0.99,
  },
  {
    hours: 6.5,
    dayFactor: 0.52,
    twilightFactor: 0.55,
    nightGlow: 0.05,
    starIntensity: 0,
    moonVisible: 0,
    sunColor: rgb('#ffcf96'),
    sunIntensity: 1.5,
    campusSunIntensity: 1.8,
    hemiSkyColor: rgb('#f7d4b2'),
    hemiGroundColor: rgb('#6a5743'),
    hemiIntensity: 1.08,
    skyZenithColor: rgb('#4a79b8'),
    skyHorizonColor: rgb('#ffd4a7'),
    skySunGlowColor: rgb('#ffd696'),
    cloudLitColor: rgb('#ffe3be'),
    cloudShadowColor: rgb('#9c8e9e'),
    fogColor: rgb('#f0c8a8'),
    campusFogColor: rgb('#e4c1a4'),
    campusReflectionTint: [0.9, 0.86, 0.82],
    campusEnvironmentIntensity: 0.42,
    clearColor: rgb('#132633'),
    exposure: 1,
  },
  {
    hours: 7.5,
    dayFactor: 0.88,
    twilightFactor: 0.1,
    nightGlow: 0,
    starIntensity: 0,
    moonVisible: 0,
    sunColor: rgb('#ffe3bf'),
    sunIntensity: 2.05,
    campusSunIntensity: 2.6,
    hemiSkyColor: rgb('#d9e7f8'),
    hemiGroundColor: rgb('#8a7d68'),
    hemiIntensity: 1.32,
    skyZenithColor: rgb('#3a77c4'),
    skyHorizonColor: rgb('#cfe2ee'),
    skySunGlowColor: rgb('#ffe8bd'),
    cloudLitColor: rgb('#fff4e4'),
    cloudShadowColor: rgb('#a9b6cc'),
    fogColor: rgb('#cfe0ea'),
    campusFogColor: rgb('#c5d7e2'),
    campusReflectionTint: [0.82, 0.89, 0.97],
    campusEnvironmentIntensity: 0.5,
    clearColor: rgb('#0e2631'),
    exposure: 1,
  },
  {
    hours: 9.5,
    dayFactor: 1,
    twilightFactor: 0,
    nightGlow: 0,
    starIntensity: 0,
    moonVisible: 0,
    sunColor: rgb('#fff2dc'),
    sunIntensity: 2.35,
    campusSunIntensity: 3.1,
    hemiSkyColor: rgb('#bfdcf8'),
    hemiGroundColor: rgb('#8a7b63'),
    hemiIntensity: 1.43,
    skyZenithColor: rgb('#3474c8'),
    skyHorizonColor: rgb('#c2ddeb'),
    skySunGlowColor: rgb('#fff0cc'),
    cloudLitColor: rgb('#ffffff'),
    cloudShadowColor: rgb('#a9bdd6'),
    fogColor: rgb('#c2ddeb'),
    campusFogColor: rgb('#b8cddd'),
    campusReflectionTint: [0.79, 0.9, 1],
    campusEnvironmentIntensity: 0.54,
    clearColor: rgb('#0d2631'),
    exposure: 1,
  },
  {
    hours: 12,
    dayFactor: 1,
    twilightFactor: 0,
    nightGlow: 0,
    starIntensity: 0,
    moonVisible: 0,
    sunColor: rgb('#fff8ec'),
    sunIntensity: 2.4,
    campusSunIntensity: 3.15,
    hemiSkyColor: rgb('#c2defa'),
    hemiGroundColor: rgb('#91816a'),
    hemiIntensity: 1.45,
    skyZenithColor: rgb('#2f70c6'),
    skyHorizonColor: rgb('#c2ddeb'),
    skySunGlowColor: rgb('#fff3d4'),
    cloudLitColor: rgb('#ffffff'),
    cloudShadowColor: rgb('#adc0d8'),
    fogColor: rgb('#c2ddeb'),
    campusFogColor: rgb('#b8cddd'),
    campusReflectionTint: [0.79, 0.9, 1],
    campusEnvironmentIntensity: 0.54,
    clearColor: rgb('#0d2631'),
    exposure: 1,
  },
  {
    hours: 15.5,
    dayFactor: 1,
    twilightFactor: 0,
    nightGlow: 0,
    starIntensity: 0,
    moonVisible: 0,
    sunColor: rgb('#fff0d8'),
    sunIntensity: 2.35,
    campusSunIntensity: 3.1,
    hemiSkyColor: rgb('#c0dcf8'),
    hemiGroundColor: rgb('#8e7d64'),
    hemiIntensity: 1.43,
    skyZenithColor: rgb('#3272c5'),
    skyHorizonColor: rgb('#c2ddeb'),
    skySunGlowColor: rgb('#ffedc4'),
    cloudLitColor: rgb('#fffaf2'),
    cloudShadowColor: rgb('#a8bbd4'),
    fogColor: rgb('#c2ddeb'),
    campusFogColor: rgb('#b8cddd'),
    campusReflectionTint: [0.79, 0.9, 1],
    campusEnvironmentIntensity: 0.54,
    clearColor: rgb('#0d2631'),
    exposure: 1,
  },
  {
    hours: 17,
    dayFactor: 0.94,
    twilightFactor: 0.08,
    nightGlow: 0,
    starIntensity: 0,
    moonVisible: 0,
    sunColor: rgb('#ffd9a8'),
    sunIntensity: 2,
    campusSunIntensity: 2.7,
    hemiSkyColor: rgb('#ecd8c4'),
    hemiGroundColor: rgb('#806a52'),
    hemiIntensity: 1.35,
    skyZenithColor: rgb('#4577b8'),
    skyHorizonColor: rgb('#f0d6b4'),
    skySunGlowColor: rgb('#ffd594'),
    cloudLitColor: rgb('#ffe8c8'),
    cloudShadowColor: rgb('#a598a2'),
    fogColor: rgb('#e7cfb8'),
    campusFogColor: rgb('#e0c6b0'),
    campusReflectionTint: [0.83, 0.88, 0.94],
    campusEnvironmentIntensity: 0.5,
    clearColor: rgb('#0f2631'),
    exposure: 1,
  },
  {
    hours: 17.75,
    dayFactor: 0.6,
    twilightFactor: 0.65,
    nightGlow: 0.12,
    starIntensity: 0.01,
    moonVisible: 0.05,
    sunColor: rgb('#ffb877'),
    sunIntensity: 1.55,
    campusSunIntensity: 2.1,
    hemiSkyColor: rgb('#f2bd8e'),
    hemiGroundColor: rgb('#624c3e'),
    hemiIntensity: 1.15,
    skyZenithColor: rgb('#4a6da8'),
    skyHorizonColor: rgb('#ffb37a'),
    skySunGlowColor: rgb('#ffb066'),
    cloudLitColor: rgb('#ffc89a'),
    cloudShadowColor: rgb('#8e7386'),
    fogColor: rgb('#eba67f'),
    campusFogColor: rgb('#e29b78'),
    campusReflectionTint: [0.94, 0.84, 0.74],
    campusEnvironmentIntensity: 0.43,
    clearColor: rgb('#142633'),
    exposure: 1,
  },
  {
    hours: 18,
    dayFactor: 0.36,
    twilightFactor: 1,
    nightGlow: 0.3,
    starIntensity: 0.06,
    moonVisible: 0.18,
    sunColor: rgb('#ff9f60'),
    sunIntensity: 1.25,
    campusSunIntensity: 1.65,
    hemiSkyColor: rgb('#e6916d'),
    hemiGroundColor: rgb('#40302e'),
    hemiIntensity: 0.95,
    skyZenithColor: rgb('#36467c'),
    skyHorizonColor: rgb('#ff9466'),
    skySunGlowColor: rgb('#ff9a5c'),
    cloudLitColor: rgb('#ffb08a'),
    cloudShadowColor: rgb('#6a5268'),
    fogColor: rgb('#d98d70'),
    campusFogColor: rgb('#cf826c'),
    campusReflectionTint: [0.92, 0.76, 0.68],
    campusEnvironmentIntensity: 0.36,
    clearColor: rgb('#192633'),
    exposure: 0.99,
  },
  {
    hours: 18.5,
    dayFactor: 0.14,
    twilightFactor: 0.62,
    nightGlow: 0.62,
    starIntensity: 0.24,
    moonVisible: 0.5,
    sunColor: rgb('#d9a7a0'),
    sunIntensity: 0.75,
    campusSunIntensity: 0.9,
    hemiSkyColor: rgb('#9b7893'),
    hemiGroundColor: rgb('#241f2c'),
    hemiIntensity: 0.78,
    skyZenithColor: rgb('#1f2a58'),
    skyHorizonColor: rgb('#d3776c'),
    skySunGlowColor: rgb('#c47684'),
    cloudLitColor: rgb('#c08d9e'),
    cloudShadowColor: rgb('#312c4b'),
    fogColor: rgb('#77576f'),
    campusFogColor: rgb('#63465c'),
    campusReflectionTint: [0.72, 0.61, 0.68],
    campusEnvironmentIntensity: 0.28,
    clearColor: rgb('#0c1826'),
    exposure: 0.97,
  },
  {
    hours: 19.25,
    dayFactor: 0.03,
    twilightFactor: 0.16,
    nightGlow: 1,
    starIntensity: 0.88,
    moonVisible: 0.95,
    sunColor: rgb('#b9c0e8'),
    sunIntensity: 0.5,
    campusSunIntensity: 0.54,
    hemiSkyColor: rgb('#3c4775'),
    hemiGroundColor: rgb('#131624'),
    hemiIntensity: 0.62,
    skyZenithColor: rgb('#0c1638'),
    skyHorizonColor: rgb('#252a55'),
    skySunGlowColor: rgb('#3f4778'),
    cloudLitColor: rgb('#7d7fa8'),
    cloudShadowColor: rgb('#1b203b'),
    fogColor: rgb('#1c2139'),
    campusFogColor: rgb('#14192e'),
    campusReflectionTint: [0.45, 0.48, 0.65],
    campusEnvironmentIntensity: 0.2,
    clearColor: rgb('#071221'),
    exposure: 0.96,
  },
  { hours: 20.5, ...NIGHT },
  { hours: 24, ...NIGHT },
];

function smoothstep(t: number): number {
  const x = THREE.MathUtils.clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
}

function mix(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function mixTriple(a: Triple, b: Triple, t: number): Triple {
  return [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
}

function blendPalette(a: Palette, b: Palette, t: number): Palette {
  return {
    dayFactor: mix(a.dayFactor, b.dayFactor, t),
    twilightFactor: mix(a.twilightFactor, b.twilightFactor, t),
    nightGlow: mix(a.nightGlow, b.nightGlow, t),
    starIntensity: mix(a.starIntensity, b.starIntensity, t),
    moonVisible: mix(a.moonVisible, b.moonVisible, t),
    sunColor: mixTriple(a.sunColor, b.sunColor, t),
    sunIntensity: mix(a.sunIntensity, b.sunIntensity, t),
    campusSunIntensity: mix(a.campusSunIntensity, b.campusSunIntensity, t),
    hemiSkyColor: mixTriple(a.hemiSkyColor, b.hemiSkyColor, t),
    hemiGroundColor: mixTriple(a.hemiGroundColor, b.hemiGroundColor, t),
    hemiIntensity: mix(a.hemiIntensity, b.hemiIntensity, t),
    skyZenithColor: mixTriple(a.skyZenithColor, b.skyZenithColor, t),
    skyHorizonColor: mixTriple(a.skyHorizonColor, b.skyHorizonColor, t),
    skySunGlowColor: mixTriple(a.skySunGlowColor, b.skySunGlowColor, t),
    cloudLitColor: mixTriple(a.cloudLitColor, b.cloudLitColor, t),
    cloudShadowColor: mixTriple(a.cloudShadowColor, b.cloudShadowColor, t),
    fogColor: mixTriple(a.fogColor, b.fogColor, t),
    campusFogColor: mixTriple(a.campusFogColor, b.campusFogColor, t),
    campusReflectionTint: mixTriple(a.campusReflectionTint, b.campusReflectionTint, t),
    campusEnvironmentIntensity: mix(a.campusEnvironmentIntensity, b.campusEnvironmentIntensity, t),
    clearColor: mixTriple(a.clearColor, b.clearColor, t),
    exposure: mix(a.exposure, b.exposure, t),
  };
}

function samplePalette(hours: number): Palette {
  for (let i = 0; i < KEYFRAMES.length - 1; i++) {
    const a = KEYFRAMES[i];
    const b = KEYFRAMES[i + 1];
    if (hours >= a.hours && hours <= b.hours) {
      const span = b.hours - a.hours;
      const t = span > 0 ? smoothstep((hours - a.hours) / span) : 1;
      return blendPalette(a, b, t);
    }
  }
  return NIGHT;
}

function toColor(triple: Triple): THREE.Color {
  return new THREE.Color().setRGB(triple[0], triple[1], triple[2]);
}

function clampLightDirection(source: THREE.Vector3, minimumY: number): THREE.Vector3 {
  if (source.y >= minimumY) return source.clone();
  const horizontal = Math.hypot(source.x, source.z);
  if (horizontal < 1e-6) return new THREE.Vector3(0, 1, 0);
  const scale = Math.sqrt(Math.max(0, 1 - minimumY * minimumY)) / horizontal;
  return new THREE.Vector3(source.x * scale, minimumY, source.z * scale);
}

export function evaluateDayNight(hours: number): DayNightState {
  const h = normalizeHours(hours);
  const palette = samplePalette(h);
  const phase = dayPhaseForHours(h);

  const solarAngle = ((h - 6) / 24) * Math.PI * 2;
  const tilt = 0.28;
  const sunDirection = new THREE.Vector3(
    Math.cos(solarAngle),
    Math.sin(solarAngle) * Math.cos(tilt),
    Math.sin(solarAngle) * Math.sin(tilt),
  ).normalize();

  const moonAngle = solarAngle - Math.PI;
  const moonTilt = -0.32;
  const moonDirection = new THREE.Vector3(
    Math.cos(moonAngle),
    Math.sin(moonAngle) * Math.cos(moonTilt),
    Math.sin(moonAngle) * Math.sin(moonTilt),
  ).normalize();

  // Reuse one shadow map. Let the last direct sunlight die away before
  // switching azimuth, then bring up the moon through the horizon haze.
  const handoff = -0.08;
  const solar = sunDirection.y >= handoff;
  const direct = solar
    ? smoothstep((sunDirection.y - handoff) / 0.14)
    : smoothstep((handoff - sunDirection.y) / 0.36);
  const lightDirection = solar
    ? clampLightDirection(sunDirection, 0.22)
    : clampLightDirection(moonDirection, 0.25);

  return {
    hours: h,
    minutes: minutesFromHours(h),
    phase: phase.phase,
    phaseLabel: phase.label,
    sunDirection,
    moonDirection,
    lightDirection,
    sunElevation: Math.asin(THREE.MathUtils.clamp(sunDirection.y, -1, 1)),
    dayFactor: palette.dayFactor,
    twilightFactor: palette.twilightFactor,
    nightGlow: palette.nightGlow,
    starIntensity: palette.starIntensity,
    moonVisible: palette.moonVisible,
    sunColor: toColor(palette.sunColor),
    sunIntensity: palette.sunIntensity * direct,
    campusSunIntensity: palette.campusSunIntensity * direct,
    hemiSkyColor: toColor(palette.hemiSkyColor),
    hemiGroundColor: toColor(palette.hemiGroundColor),
    hemiIntensity: palette.hemiIntensity + (1 - direct) * 0.38,
    skyZenithColor: toColor(palette.skyZenithColor),
    skyHorizonColor: toColor(palette.skyHorizonColor),
    skySunGlowColor: toColor(palette.skySunGlowColor),
    cloudLitColor: toColor(palette.cloudLitColor),
    cloudShadowColor: toColor(palette.cloudShadowColor),
    fogColor: toColor(palette.fogColor),
    campusFogColor: toColor(palette.campusFogColor),
    campusReflectionTint: toColor(palette.campusReflectionTint),
    campusEnvironmentIntensity: palette.campusEnvironmentIntensity,
    clearColor: toColor(palette.clearColor),
    exposure: palette.exposure,
  };
}
