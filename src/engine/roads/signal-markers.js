const gap=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);

// Co-located demands share a map symbol while retaining separate identities.
export function groupSignalAnomalies(plan) {
  const groups=[];
  for (const anomaly of plan?.anomalies??[]) {
    if (!anomaly.at) continue;
    const group=groups.find(g=>gap(g.at,anomaly.at)<=.001);
    if (group) group.ids.push(anomaly.id);
    else groups.push({at:anomaly.at,ids:[anomaly.id]});
  }
  return groups;
}

export function selectSignalAnomaly(plan, at, radius=1.2) {
  let selected,nearest=radius;
  for (const group of groupSignalAnomalies(plan)) {
    const distance=gap(group.at,at);
    if (distance<=nearest) { selected=group; nearest=distance; }
  }
  return selected ? {anomalyIds:selected.ids} : null;
}
