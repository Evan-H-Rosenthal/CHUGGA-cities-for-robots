export const parkPathDefaults = { promenade: 5, primary: 3.8, secondary: 2.7, connector: 2.2, scenic: 1.2 };
export const parkPathFields = [
  { key: 'promenade', label: 'Grand promenade (m)', min: 4.5, max: 6 },
  { key: 'primary', label: 'Primary path (m)', min: 3, max: 4.5 },
  { key: 'secondary', label: 'Secondary path (m)', min: 2, max: 3 },
  { key: 'connector', label: 'Facility connector (m)', min: 1.8, max: 2.5 },
  { key: 'scenic', label: 'Scenic trail (m)', min: 0.8, max: 1.5 },
];

export function validParkWidths(settings) {
  return parkPathFields.every(({key,min,max})=>Number.isFinite(settings[key])&&settings[key]>=min&&settings[key]<=max);
}
