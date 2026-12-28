export const originalRoadWidths = { minor: 2, major: 4, riverbank: 4, main: 5, coastal: 5 };
export const laneWidth = 3.05;
export const oneWayWidth = 3.4;
export const expandedDefaults = { localParking: 0.45, avenueParking: 0.22, turningFrequency: 0.65 };
export const sidewalkWidth = 2.25;
export const lanesPerDirection = { minor: 1, major: 2, riverbank: 2, main: 2, coastal: 1 };
export const medianWidth = 1.8;
export const isAvenue = kind => lanesPerDirection[kind] === 2;
export const hasMedian = kind => kind === 'main';
export const metricRoadWidths = { ...Object.fromEntries(Object.entries(lanesPerDirection)
  .map(([kind, lanes]) => [kind, Number((lanes * 2 * laneWidth + (hasMedian(kind) ? medianWidth : 0)).toFixed(2))])),
  oneway: oneWayWidth };

export function streetGenerationSettings(settings, roomierBlocks) {
  if (!roomierBlocks) return settings;
  return {
    ...settings,
    minorSpacing: Math.max(settings.minorSpacing, 32),
    minorTest: Math.max(settings.minorTest, 23),
    majorSpacing: Math.max(settings.majorSpacing, 120),
    majorTest: Math.max(settings.majorTest, 40),
  };
}
