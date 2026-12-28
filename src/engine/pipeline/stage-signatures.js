const minorFields = new Set(['minorSpacing', 'minorTest', 'minorLookahead', 'collideEarly', 'smallParks']);
const buildingFields = new Set(['minArea', 'shrinkSpacing', 'chanceNoDivide', 'vacantLots']);
export function settingStage(key) {
  return buildingFields.has(key) ? 3 : minorFields.has(key) ? 2 : 1;
}

// A signature contains only settings read by this checkpoint. The UI compares
// completed checkpoints in order, so the first mismatch invalidates its suffix.
export function stageSignature(stage, {
  seed, fields, settings, streetSettings, miniParkAlgorithms, parkProbabilities,
  activityPlazas, amenitySettings, robot, largeParkArchitecture, parkSettings, stageOf, finalStage
}) {
  return JSON.stringify([
    ...(stage === 1 ? [seed.trim()] : []),
    ...fields.filter(field => stageOf(settingStage(field.key)) === stage).map(field => settings?.[field.key]),
    ...(stage === 2 ? Object.values(streetSettings) : []),
    ...(miniParkAlgorithms && stage === stageOf(3) ? Object.values(parkProbabilities) : []),
    ...(stage === stageOf(5) && activityPlazas ? [...Object.values(amenitySettings), ...Object.values(robot)] : []),
    ...(stage === finalStage || miniParkAlgorithms && stage === stageOf(3) ? Object.values(robot) : []),
    ...(largeParkArchitecture && stage === 3 ? [...Object.values(parkSettings), ...Object.values(robot)] : []),
  ]);
}
