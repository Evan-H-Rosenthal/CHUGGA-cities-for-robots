import assert from 'node:assert/strict';
import test from 'node:test';
import * as engine from '../public/vendor/mapgenerator/engine.mjs';
import { generateLabPark, fixtures, labDefaults, readParkExport } from '../src/city/park-circulation-lab.js';
import { readGeometry as read, intersection, subtract } from '../src/city/semantics/geometry.js';
test('park laboratory invokes native streamlines deterministically and retains metric geometry', async()=>{
  const first=await generateLabPark(engine,fixtures[0],'42','original',labDefaults);
  const second=await generateLabPark(engine,fixtures[0],'42','original',labDefaults);
  assert.deepEqual(first.paths,second.paths);
  assert(first.paths.length>0);assert.equal(first.diagnostics.accessibleGates.length,4);
  assert(first.regions.length>0);
  const site=read(first.boundary);
  for(const path of first.paths)assert(subtract(read(path.surface),site).getArea()<0.005);
});
test('constrained variant honors upstream excluded geometry and exposes two hierarchies',async()=>{
  const result=await generateLabPark(engine,fixtures[0],'42','constrained',{...labDefaults,water:true,openLandscape:true});
  assert(read(result.water).getArea()>0);assert(read(result.protectedLandscape).getArea()>0);
  assert(result.paths.some(p=>p.kind==='secondary'));
  for(const path of result.paths)for(const exclusion of [result.water,result.protectedLandscape])assert(intersection(read(path.surface),read(exclusion)).getArea()<0.005);
  assert.equal(result.diagnostics.accessibleGates.length,4);
  assert.equal(result.diagnostics.robotComponents,1);
  assert.deepEqual(readParkExport({parks:[fixtures[0]]})[0].boundary,fixtures[0].boundary);
});
