export const originalRoadWidths = { minor: 2, major: 4, riverbank: 4, main: 5, coastal: 5 };
export const laneWidth = 3.05;
export const sidewalkWidth = 2.25;
export const lanesPerDirection = { minor: 1, major: 2, riverbank: 2, main: 3, coastal: 1 };
export const metricRoadWidths = Object.fromEntries(Object.entries(lanesPerDirection)
  .map(([kind, lanes]) => [kind, Number((lanes * 2 * laneWidth).toFixed(2))]));
