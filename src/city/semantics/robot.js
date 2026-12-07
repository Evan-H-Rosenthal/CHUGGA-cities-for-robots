export const robotFields = [
  // Rectangular footprint from delivery_robot_simulation/config/navigation.yaml.
  { key: 'width', label: 'Robot width (m)', initial: 0.569, min: 0.1, max: 4 },
  { key: 'length', label: 'Robot length (m)', initial: 0.678, min: 0.1, max: 6 },
  { key: 'margin', label: 'Safety buffer per side (m)', initial: 0.15, min: 0, max: 2 },
];
export const robotDefaults = Object.fromEntries(robotFields.map(({ key, initial }) => [key, initial]));
export const validRobot = robot => robotFields.every(({ key, min, max }) =>
  Number.isFinite(robot[key]) && robot[key] >= min && robot[key] <= max);
