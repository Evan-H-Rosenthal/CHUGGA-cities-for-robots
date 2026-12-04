// The paper uses square 40-foot patches. Distances in the model are in patches.
export const PATCH = 12.192;
export const MIN_WORLD = 360;
export const MAX_WORLD = 2440;

export const RESIDENTIAL = 1;
export const COMMERCIAL = 2;
export const INDUSTRIAL = 3;
export const PARK = 4;
export const USES = [RESIDENTIAL, COMMERCIAL, INDUSTRIAL, PARK];
export const USE_NAME = ['', 'residential', 'commercial', 'industrial', 'park'];
export const TERTIARY = 1;
export const PRIMARY = 2;

export const properties = {
  [RESIDENTIAL]: { size: [4, 12], initial: 1, profit: 0.014 },
  [COMMERCIAL]: { size: [9, 29], initial: 3, profit: 0.02 },
  [INDUSTRIAL]: { size: [16, 48], initial: 1.8, profit: 0.023 },
  [PARK]: { size: [12, 64], initial: 0 },
};

export const profiles = {
  urban: { label: 'Urban', density: 145, preferences: [55, 28, 9, 8], block: 6, extension: [5, 10], roadLimit: 29, connectorRatio: 1.65, primaryGap: 13, grid: 0.85 },
  suburban: { label: 'Suburban', density: 82, preferences: [74, 10, 5, 11], block: 9, extension: [7, 14], roadLimit: 23, connectorRatio: 2.25, primaryGap: 19, grid: 0.24 },
  mixed: { label: 'Mixed use', density: 115, preferences: [60, 22, 9, 9], block: 7, extension: [6, 12], roadLimit: 26, connectorRatio: 1.9, primaryGap: 16, grid: 0.55 },
};
export const defaultSettings = { width: 1464, height: 1098, profile: 'mixed', density: 115, preferences: [60, 22, 9, 9] };
export const clamp = (n, min, max) => Math.max(min, Math.min(n, max));

export function resolveSettings(preset = {}) {
  const profile = Object.hasOwn(profiles, preset.profile) ? preset.profile : defaultSettings.profile;
  const fallback = profiles[profile];
  const number = (n, initial, min, max) => Number.isFinite(n) ? clamp(Math.round(n), min, max) : initial;
  const preferences = fallback.preferences.map((initial, i) => number(preset.preferences?.[i], initial, 0, 100));
  return {
    width: number(preset.width, defaultSettings.width, MIN_WORLD, MAX_WORLD),
    height: number(preset.height, defaultSettings.height, MIN_WORLD, MAX_WORLD),
    profile,
    density: number(preset.density, fallback.density, 40, 200),
    preferences,
  };
}
