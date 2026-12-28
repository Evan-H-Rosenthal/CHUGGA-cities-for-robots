
import { buildPedestrianSemantics, derivePedestrianGeometry } from '../city/semantics/index.js';

let model;

self.onmessage = ({ data }) => {
  try {
    if (data.city) model = derivePedestrianGeometry(data.city, {
      metricStreets: data.metricStreets, expandedSettings: data.expandedSettings ?? null,
    });
    const semantics = buildPedestrianSemantics(model, data.robot);
    postMessage({ semantics });
  } catch (error) {
    postMessage({ error: error.message });
  }
};
