export const robotFields = [
  { key: 'width', label: 'Robot width (m)', initial: 0.6, min: 0.1, max: 4 },
  { key: 'length', label: 'Robot length (m)', initial: 0.8, min: 0.1, max: 6 },
  { key: 'margin', label: 'Side clearance (m)', initial: 0.15, min: 0, max: 2 },
];
export const robotDefaults = Object.fromEntries(robotFields.map(({ key, initial }) => [key, initial]));
export const validRobot = robot => robotFields.every(({ key, min, max }) =>
  Number.isFinite(robot[key]) && robot[key] >= min && robot[key] <= max);
