import { generatePark } from '../../experiments/park-lab/park-circulation-lab.js';
self.onmessage=async ({data})=>{
  try {
    const engine=await import(/* @vite-ignore */ new URL('vendor/mapgenerator/engine.mjs',self.location.origin+import.meta.env.BASE_URL).href);
    const result=await generatePark(engine,data.site,data.seed,data.algorithm);
    self.postMessage({result});
  }catch(error){self.postMessage({error:String(error.message??error)});}
};
