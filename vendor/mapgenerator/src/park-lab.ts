// SPDX-License-Identifier: LGPL-3.0-only
// Park-only adapter for the existing ProbableTrain tensor and streamline engine.
import TensorField from './impl/tensor_field';
import PolygonUtil from './impl/polygon_util';
import { RK4Integrator } from './impl/integrator';
import StreamlineGenerator from './impl/streamlines';
import Vector from './vector';
import { seedRandom } from './random';

type Ring = number[][];
type Area = Ring[][];

export async function generateParkStreamlines(seed: string, areas: Area[], bounds: number[], options: any) {
    seedRandom(String(seed));
    const [minX, minY, maxX, maxY] = bounds;
    const origin = new Vector(minX-2,minY-2), dimensions = new Vector(maxX-minX+4,maxY-minY+4);
    let previous: StreamlineGenerator = null;
    const result = [];
    for (const [index, area] of areas.entries()) {
        const polygons = area.map(rings => rings.map(ring=>ring.map(([x,y])=>new Vector(x,y))));
        const field = new TensorField({globalNoise:false,noiseSizePark:options.noiseSize,noiseAnglePark:options.noiseAngle,noiseSizeGlobal:30,noiseAngleGlobal:0});
        field.parks = polygons.map(rings=>rings[0]);
        // Use a local grid basis, with the original park-specific simplex rotation.
        field.addGrid(new Vector((minX+maxX)/2,(minY+maxY)/2),Math.max(dimensions.x,dimensions.y)*4,0,options.rotation*Math.PI/180);
        field.onLand = at => polygons.some(rings=>PolygonUtil.insidePolygon(at,rings[0])&&!rings.slice(1).some(ring=>PolygonUtil.insidePolygon(at,ring)));
        const spacing = index===0?options.spacing:options.secondarySpacing;
        const params = {dsep:spacing,dtest:spacing*0.75,dstep:1,dcirclejoin:5,dlookahead:Math.min(40,spacing*2),joinangle:0.1,pathIterations:Math.ceil(Math.max(dimensions.x,dimensions.y)*2),seedTries:300,simplifyTolerance:0.35,collideEarly:index?0.65:0};
        const generator = new StreamlineGenerator(new RK4Integrator(field,params),origin,dimensions,params);
        if(previous) generator.addExistingStreamlines(previous);
        const done=generator.createAllStreamlines(true);
        while(generator.update()) {}
        await done;
        result.push(generator.allStreamlinesSimple.map(route=>route.map(at=>[at.x,at.y])));
        previous=generator;
    }
    return result;
}
