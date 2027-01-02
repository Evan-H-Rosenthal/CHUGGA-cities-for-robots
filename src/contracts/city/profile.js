// The terrain-only interchange profile. Changes to required meaning require a version.
export const cityProfile = Object.freeze({
  format: 'chugga-city',
  version: '0.1.0',
  profile: 'terrain',
});

export const areaKinds = Object.freeze({
  water: Object.freeze(['river', 'coast']),
  green: Object.freeze(['park', 'green']),
});

export const areaIdPattern = /^[a-z][a-z0-9_-]*:[a-z0-9_-]+$/;
export const areaTolerance = 0.000001;
