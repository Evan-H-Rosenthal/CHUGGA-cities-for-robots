/** In-memory, bounded-by-generation trace. No randomness or placement logic lives here. */
export function createPlazaTrace(plazaId) {
  const records = { id: 'plaza-' + plazaId, plazaId, candidates: [], events: [], rejectionCounts: {} };
  let sequence = 0;
  return {
    records,
    candidate(proposal, phase, seed) {
      const record = {
        sequence: ++sequence, id: records.candidates.length + 1, phase, seed,
        type: proposal.type, variant: proposal.variant, axis: proposal.axis,
        rank: proposal.rank, alignment: proposal.alignment, suitability: proposal.suitability,
        allowSingle: !!proposal.allowSingle, curved: !!proposal.curved,
        sites: proposal.sites.map(({ kind, site, queueDepth, assetVariant }) => ({ kind, ...site, ...(queueDepth !== undefined && { queueDepth }), ...(assetVariant && { assetVariant }) })),
      };
      records.candidates.push(record);
      return record;
    },
    event(type, detail = {}) { records.events.push({ sequence: ++sequence, type, ...detail }); },
    reject(reason, phase, candidate) {
      const key = phase + ':' + reason;
      records.rejectionCounts[key] = (records.rejectionCounts[key] ?? 0) + 1;
      if (candidate) { candidate.result = 'rejected'; candidate.reason = reason; }
    },
  };
}
