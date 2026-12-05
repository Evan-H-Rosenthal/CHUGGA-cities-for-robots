
import { buildPedestrianSemantics, derivePedestrianGeometry } from './index.js';

let model;

self.onmessage = ({ data }) => {
  try {
    if (data.city) model = derivePedestrianGeometry(data.city);
    const semantics = buildPedestrianSemantics(model, data.robot);
    postMessage({ semantics });
  } catch (error) {
    postMessage({ error: error.message });
  }
};
