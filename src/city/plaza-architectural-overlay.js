export const ARCHITECTURAL_OVERLAY_VERSION = 'rooms-rails-bays-overlay/1';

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
    if (room.area >= 14) add('roomLabel', room.id, { at: room.labelAt, roomId: room.id, text: 'R' + room.id + ' ' + room.parti });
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
  return result;
}

export function svgOverlayStyle(style) {
  return {
    fill: style.fill ?? 'none', fillOpacity: style.fillOpacity, stroke: style.stroke ?? 'none',
    strokeWidth: style.strokeWidth, strokeDasharray: style.dash?.join(' '), fontSize: style.fontSize,
    fontFamily: style.fontFamily, paintOrder: style.fontSize ? 'stroke' : undefined,
  };
}
