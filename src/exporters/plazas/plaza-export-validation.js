import { architecturalOverlayPrimitives, ARCHITECTURAL_OVERLAY_VERSION, ACTIVITY_OVERLAY_VERSION } from '../../viewer/plaza-architectural-overlay.js';

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
function requireMatch(condition, plazaId, detail) {
  if (!condition) throw new Error('Architectural export mismatch for plaza-' + plazaId + ': ' + detail);
}

export function architecturalTraceRecords(model) {
  const designs = new Map(model.geometry.plazaDesigns.map(design => [design.plazaId, design]));
  return model.plazaTrace.map(trace => {
    const design = designs.get(trace.plazaId);
    if (!design?.architectural) return trace;
    return {
      ...trace,
      architectural: design.architectural,
      selectedComposition: design.composition,
      visualDiagnostics: { version: model.geometry.plazaAmenityAllocation ? ACTIVITY_OVERLAY_VERSION : ARCHITECTURAL_OVERLAY_VERSION, primitives: architecturalOverlayPrimitives(design) },
    };
  });
}

/** Reject mixed or incomplete checkpoint data before producing an analysis dataset. */
export function validateArchitecturalExport(after, model) {
  const designs = new Map(after.plazaDesigns.map(design => [design.plazaId, design]));
  const placedDesigns = new Map((model.geometry?.plazaDesigns ?? []).map(design => [design.plazaId, design]));
  const traces = new Map((model.plazaTrace ?? []).map(trace => [trace.plazaId, trace]));
  const fixtures = new Map(model.exportFurniture.map(item => [item.id, item]));
  const allocation = model.geometry?.plazaAmenityAllocation;
  const summary = { ordinaryPlazas: 0, civicPlazas: 0, skippedPlazas: 0, rooms: 0, rails: 0, installedBays: 0, omittedBays: 0, sharedPaths: 0 };
  if (allocation) Object.assign(summary,{activityPads:0,socialPatches:0,supportingAttachments:0,approachTargets:0});
  for (const plaza of after.plazaCandidates.filter(record => record.use === 'plaza')) {
    const id = plaza.id, design = designs.get(id), trace = traces.get(id);
    requireMatch(trace, id, 'generation trace is missing');
    if (design?.civic) { summary.civicPlazas++; continue; }
    if (!design && trace.events.some(event => event.type === 'skipped')) { summary.skippedPlazas++; continue; }
    const plan = design?.architectural;
    requireMatch(plan, id, 'ordinary plaza has no rooms/rails/bays plan; regenerate from Step 5 in the new checkpoint');
    const placed = placedDesigns.get(id);
    requireMatch(placed && same(placed.architectural, plan) && same(placed.composition, design.composition),
      id, 'furniture-stage snapshot differs from final clearance-stage design');
    const alternatives = trace.events.filter(event => event.type === 'architectural-alternative');
    const selected = alternatives.find(event => event.index === design.composition.selected);
    requireMatch(alternatives.length === 3 && selected, id, 'selected architectural alternative is absent from the trace');
    requireMatch(same(selected.score, design.composition.score) && same(selected.rails, plan.rails) &&
      same(selected.sharedPaths, plan.sharedPaths) && same(plan.sharedPaths, design.circulationRoutes),
      id, 'selected alternative differs from the rendered plan');
    const roomIds = new Set(plan.rooms.map(room => room.id));
    const modules = new Map(design.modules.map(module => [module.id, module]));
    const finalModules = new Map(trace.events.filter(event => event.type === 'final-module').map(event => [event.moduleId, event]));
    if (allocation) requireMatch(plan.activity, id, 'activity checkpoint is missing its room program');
    if (plan.activity) {
      requireMatch(allocation,id,'activity program is missing the citywide allocation');
      requireMatch(same(selected.activity, plan.activity), id, 'selected activity program differs from the trace');
      for (const feature of [...plan.activity.pads, ...plan.activity.patches, ...plan.activity.supportingAmenities]) {
        const module = modules.get(feature.moduleId), final = finalModules.get(feature.moduleId);
        requireMatch(roomIds.has(feature.roomId) && feature.geometry && feature.itemIds?.length && module && final?.candidateId === feature.candidateId &&
          same(feature.itemIds,module.itemIds) && feature.itemIds.every(itemId=>fixtures.get(itemId)?.moduleId===module.id),id,'activity feature differs from installed module: '+feature.id);
        if (feature.approach) requireMatch(feature.approachGeometry,id,'vendor approach region is missing');
      }
      summary.activityPads+=plan.activity.pads.length;
      summary.socialPatches+=plan.activity.patches.length;
      summary.supportingAttachments+=plan.activity.supportingAmenities.length;
      summary.approachTargets+=plan.activity.pads.filter(pad=>pad.approach).length;
    }
    summary.ordinaryPlazas++;
    summary.rooms += plan.rooms.length;
    summary.rails += plan.rails.length;
    summary.sharedPaths += plan.sharedPaths.length;
    for (const room of plan.rooms) requireMatch(room.geometry && (room.area < 14 || room.labelAt), id, 'room geometry or label is missing');
    for (const rail of plan.rails) {
      requireMatch(roomIds.has(rail.roomId) && rail.geometry && Array.isArray(rail.bays), id, 'rail is missing its room, geometry or bays');
      for (const bay of rail.bays) {
        if (!bay.installed) {
          requireMatch(bay.center && bay.reason, id, 'omitted bay is missing its marker or rejection reason');
          summary.omittedBays++;
          continue;
        }
        const module = modules.get(bay.moduleId), final = finalModules.get(bay.moduleId);
        requireMatch(bay.geometry && bay.itemIds?.length && module?.bayId === bay.id && module.railId === rail.id &&
          Number.isInteger(bay.candidateId) && trace.candidates.some(candidate => candidate.id === bay.candidateId && candidate.result === 'valid') &&
          final?.candidateId === bay.candidateId && same(module.itemIds, bay.itemIds) && same(final.itemIds, bay.itemIds),
          id, 'installed bay does not match the committed module and trace: ' + bay.id);
        for (const itemId of bay.itemIds) {
          const item = fixtures.get(itemId);
          requireMatch(item?.plazaId === id && item.moduleId === module.id && item.railId === rail.id && item.bayId === bay.id && item.geometry,
            id, 'installed fixture does not match its bay: ' + itemId);
        }
        summary.installedBays++;
      }
    }
  }
  if (allocation) {
    const ordinaryIds=new Set([...designs.values()].filter(design=>design.architectural).map(design=>design.plazaId));
    for (const [kind,goal] of Object.entries(allocation.goals)) {
      const installed=new Set([...fixtures.values()].filter(item=>ordinaryIds.has(item.plazaId)&&
        (item.activityKind===kind||kind==='social'&&item.kind==='tableSet')).map(item=>item.plazaId));
      requireMatch(goal.installed.length===installed.size&&goal.installed.every(id=>installed.has(id))&&goal.shortfall===Math.max(0,goal.target-installed.size),'city','amenity allocation totals disagree for '+kind);
    }
  }
  return summary;
}
