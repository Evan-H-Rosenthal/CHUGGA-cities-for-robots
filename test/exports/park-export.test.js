import test from 'node:test';
import assert from 'node:assert/strict';
import { inflateSync } from 'node:zlib';
import { polygon,write } from '../../src/engine/geometry/geometry.js';
import { createParkDataset,parkDiagnostics } from '../../src/exporters/parks/park-dataset.js';
import { createParkPdf,createParkSvg } from '../../src/exporters/parks/park-contact-sheets.js';
const box=(x,y,w,h)=>write(polygon([[x,y],[x+w,y],[x+w,y+h],[x,y+h]]));
test('exports every park once with stable IDs, contextual geometry and actual diagnostics',async()=>{
  const mini=box(10,10,25,25),large=box(55,10,30,40),path=box(10,20,25,3);
  const gate={id:1,miniParkId:'mini-park-1',threshold:[10,21.5],pathProbe:[12,21.5],robotAccessible:true};
  const tree={id:'tree-1',kind:'tree',center:[20,15],geometry:box(19.8,14.8,.4,.4),tree:{canopyGeometry:box(17,12,6,6),trunkGeometry:box(19.8,14.8,.4,.4),archetype:'broadCanopy'},canopyDiameter:6,miniParkId:'mini-park-1'};
  const before={surfaces:{parkGrass:mini,parkPath:path}};
  const after={...before,miniParkPlans:[{id:'mini-park-1',algorithm:'Cells',geometry:mini,vegetation:{count:1,coverage:.3,rejections:{spacing:4}},destinations:[],voronoi:{cells:[{original:mini}]}}],
    parkRegions:[{id:1,geometry:mini},{id:2,geometry:large}],parkEntrances:[gate],parkPathComponents:[],parkPathCenterlines:[],
    robot:{requiredClearanceMeters:1.2},connectivity:{robotComponents:[{id:1,geometry:box(11,20.6,23,1.8)}]},
    buildings:[{id:4,geometry:box(36,10,4,6)}],streetFurniture:[tree],crossings:[],validation:{invalidPolygons:[]}};
  const dataset=createParkDataset({city:{seed:'42',width:100,height:100,radialCenters:[{center:{x:70,y:25}}]},before,after,stageInputs:[{miniParkAlgorithms:true}],revision:'test'});
  assert.equal(dataset.parkCount,2);assert.equal(dataset.parks[0].id,'mini-park-1');assert.equal(dataset.parks[1].id,'park-region-2');assert.equal(dataset.parks[1].kind,'civic');
  const p=dataset.parks[0];
  assert.equal(p.vegetation.rejections.spacing,4);assert.equal(p.diagnostics.accessibleEntrances,1);assert.equal(p.adjacentBuildings.length,1);
  assert(p.furniture[0].tree.canopyGeometry);assert(p.furniture[0].robotClearanceFootprint);
  assert.equal(parkDiagnostics(dataset).parks[0].vegetation.count,1);
  const svg=createParkSvg(p,dataset.metadata);
  assert(svg.includes('mini-park-1')&&svg.includes('Navigation and diagnostics')&&svg.includes('Ground / pre-furniture'));
  const pdf=Buffer.from(await (await createParkPdf(dataset)).arrayBuffer());
  assert(pdf.toString('latin1').includes('/Count 2'));
  const streams=[...pdf.toString('latin1').matchAll(/stream\n([\s\S]*?)\nendstream/g)];
  const contents=streams.map(match=>inflateSync(Buffer.from(match[1],'latin1')).toString()).join('\n');
  assert(contents.includes('1 1 1 RG'));
  assert(contents.includes('Furnished park')&&contents.includes('mini-park-1')&&contents.includes('park-region-2'));
});
