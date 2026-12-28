import assert from 'node:assert/strict';
import test from 'node:test';
import * as engine from '../../public/vendor/mapgenerator/engine.mjs';
import {generateShape,generateEntrances,generatePark,initialSite} from '../../experiments/park-lab/park-circulation-lab.js';
import {readGeometry as read,intersection,subtract} from '../../src/engine/geometry/geometry.js';
test('Park Lab generates valid selectable polygon and blob shapes with spaced gates',()=>{
 for(const n of ['3','4','20','']){const shape=generateShape(n,'seed');assert(read(shape).isValid());assert.equal(shape.coordinates[0].length,n===''?129:Number(n)+1);const gates=generateEntrances(shape,20,'gates');assert.equal(gates.length,20);for(const [i,p] of gates.entries())for(const q of gates.slice(0,i))assert(Math.hypot(p[0]-q[0],p[1]-q[1])>5);}
});
test('ProbableTrain and Cells generate deterministic metric park plans',async()=>{
 const site=initialSite(),boundary=read(site.boundary);
 for(const algorithm of ['ProbableTrain','Cells']){const a=await generatePark(engine,site,'42',algorithm),b=await generatePark(engine,site,'42',algorithm);assert.deepEqual(a,b);assert(read(a.paths).getArea()>0);assert(subtract(read(a.paths),boundary).getArea()<.005);assert(intersection(read(a.sidewalk),boundary).getArea()<.005);if(algorithm==='Cells')assert(a.features.length>0);}
});
