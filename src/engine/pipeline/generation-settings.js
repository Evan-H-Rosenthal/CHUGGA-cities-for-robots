const pick = (settings, keys) => Object.fromEntries(keys.map(key => [key, settings[key]]));

function radialSettings(data) {
  return {
    designRadialCenters: !!data.designedPlazas,
    repairCircularRings: !!data.composedPlazas,
    rebuildRadialGraph: !!data.composedPlazas,
    upstreamCivicCenters: !!data.upstreamCivic
  };
}

export function terrainSettings(data) {
  return { ...data.settings, ...radialSettings(data) };
}

export function streetInputs(data) {
  const local = {
    ...pick(data.settings, ['minorSpacing', 'minorTest', 'minorLookahead', 'collideEarly', 'smallParks']),
    ...radialSettings(data)
  };
  // The session owns the live callback. Only its enabled state belongs in the manifest.
  const options = {
    metricStreets: true,
    expandedSettings: data.streetSettings,
    designedPlazas: !!data.designedPlazas,
    composedPlazas: !!data.composedPlazas,
    refinedUrban: !!data.upstreamCivic,
    tracePlazas: !!data.upstreamCivic,
    architecturalPlazas: !!data.architecturalPlazas,
    activityPlazas: !!data.activityPlazas,
    miniParkAlgorithms: !!data.miniParkAlgorithms,
    ...(data.signalPlan&&{signalPlan:true}),
    corridorCheck: !!data.corridorCheck,
    surfaceIntegrity: !!data.surfaceIntegrity,
    roadRefinement: !!data.roadRefinement,
    miniParkRobot: data.robot,
    largeParkArchitecture: !!data.largeParkArchitecture,
    landscapeRooms: !!data.landscapeRooms,
    landscapeComposition: !!data.landscapeComposition
  };
  return { local, options, refineParcelNetwork: options.roadRefinement };
}

export function sessionOptions({ options, refineParcelNetwork }, session) {
  return {
    ...options,
    refineParcelNetwork: refineParcelNetwork ? session.refineParcelNetwork : undefined
  };
}

export function buildingInputs(data) {
  const parcels = pick(data.settings, ['minArea', 'shrinkSpacing', 'chanceNoDivide', 'vacantLots']);
  return { parcels, robot: data.robot, probabilities: data.parkProbabilities };
}

// Ground inherits the building session without additional settings.
export function groundInputs() {
  return {};
}

export function furnitureInputs(data) {
  return { amenityDefaults: data.amenitySettings, robot: data.robot };
}

export function clearanceInputs(data) {
  return { robot: data.robot };
}
