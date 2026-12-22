export const ARCHITECTURAL_OVERLAY_VERSION = 'rooms-rails-bays-overlay/1';
export const ACTIVITY_OVERLAY_VERSION = 'rooms-rails-bays-activity-overlay/1';

// All dimensions are in map meters. Both the interactive SVG and the PDF
// consume these exact definitions, including opacity, dash lengths and labels.
export const architecturalOverlayStyles = {
  room: { fill: '#7352a2', fillOpacity: 20 / 255, stroke: '#7146a4', strokeWidth: 0.28, dash: [1.1, 0.7] },
  roomLabel: { fill: '#442572', stroke: '#f8f5eb', strokeWidth: 0.22, fontSize: 0.95, fontFamily: 'Helvetica, Arial, sans-serif' },
  gathering: { fill: '#5ca46e', fillOpacity: 68 / 255, stroke: '#3d8950', strokeWidth: 0.18 },
  sharedPath: { stroke: '#277ac4', strokeWidth: 0.32 },
  rail: { stroke: '#c76e22', strokeWidth: 0.4, dash: [0.8, 0.3] },
  installedBay: { fill: '#26955c', fillOpacity: 24 / 255, stroke: '#18874b', strokeWidth: 0.24 },
  omittedBay: { fill: '#fae5de', stroke: '#b54739', strokeWidth: 0.15, radius: 0.48 },
  amenityPad: { fill: '#d25a86', fillOpacity: 0.18, stroke: '#96385f', strokeWidth: 0.32, dash: [0.7, 0.3] },
  socialPatch: { fill: '#e6b442', fillOpacity: 0.20, stroke: '#94701f', strokeWidth: 0.27 },
  supportingAmenity: { fill: '#57b2b7', fillOpacity: 0.2, stroke: '#237f87', strokeWidth: 0.25 },
  amenityApproach: { fill: '#f8f5eb', stroke: '#96385f', strokeWidth: 0.23, radius: 0.38 },
  amenityApproachArea: { fill: '#d25a86', fillOpacity: 0.07, stroke: '#96385f', strokeWidth: 0.18, dash: [0.4,0.3] },
};

export function architecturalOverlayPrimitives(design) {
  const plan = design?.architectural;
  if (!plan) return [];
  const result = [];
  function add(style, id, data) {
    result.push({ id: 'plaza-' + design.plazaId + '/' + style + '/' + id, plazaId: design.plazaId, style, ...data });
  }
  for (const room of plan.rooms) {
    add('room', room.id, { geometry: room.geometry, roomId: room.id, title: room.parti + ' room ' + room.id });
    const program = plan.activity?.roomPrograms.find(program => program.roomId === room.id);
    if (room.area >= 14) add('roomLabel', room.id, { at: room.labelAt, roomId: room.id, text: 'R' + room.id + ' ' + room.parti + (program ? ' / ' + program.activity : '') });
  }
  for (const gathering of plan.namedVoids) {
    add('gathering', gathering.roomId, { geometry: gathering.geometry, roomId: gathering.roomId, title: 'Intentional gathering space' });
  }
  for (const [index, path] of plan.sharedPaths.entries()) {
    add('sharedPath', index, { geometry: { type: 'LineString', coordinates: path } });
  }
  for (const rail of plan.rails) {
    add('rail', rail.id, { geometry: rail.geometry, railId: rail.id, roomId: rail.roomId, title: rail.motif + ' rail; ' + rail.pitch.toFixed(2) + ' m pitch' });
    for (const bay of rail.bays) {
      const links = { railId: rail.id, roomId: rail.roomId, bayId: bay.id };
      if (bay.installed) add('installedBay', bay.id, { ...links, geometry: bay.geometry, title: bay.moduleVariant, moduleId: bay.moduleId, itemIds: bay.itemIds });
      else add('omittedBay', bay.id, { ...links, at: bay.center, title: bay.reason });
    }
  }
  if (plan.activity) {
    for (const [style, features] of [['amenityPad', plan.activity.pads], ['socialPatch', plan.activity.patches], ['supportingAmenity', plan.activity.supportingAmenities]]) {
      for (const feature of features) {
        add(style, feature.id, { geometry: feature.geometry, roomId: feature.roomId, moduleId: feature.moduleId, itemIds: feature.itemIds, title: feature.kind });
        if (feature.approachGeometry) add('amenityApproachArea', feature.id, { geometry: feature.approachGeometry, roomId: feature.roomId, title: 'Connected vendor approach region' });
        if (feature.approach) add('amenityApproach', feature.id, { at: feature.approach, roomId: feature.roomId, title: 'Vendor approach target' });
      }
    }
  }
  return result;
}

export function svgOverlayStyle(style) {
  return {
    fill: style.fill ?? 'none', fillOpacity: style.fillOpacity, stroke: style.stroke ?? 'none',
    strokeWidth: style.strokeWidth, strokeDasharray: style.dash?.join(' '), fontSize: style.fontSize,
    fontFamily: style.fontFamily, paintOrder: style.fontSize ? 'stroke' : undefined,
  };
}
