import { cleanPoints } from '../../city/semantics/geometry.js';

export const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
export const delta=(a,b)=>a.map((v,i)=>v-b[i]);
export const dot=(a,b)=>a[0]*b[0]+a[1]*b[1];
export const unit=v=>{const length=Math.hypot(...v);return length?v.map(x=>x/length):[0,0];};
export const angle=(a,b)=>Math.acos(Math.max(-1,Math.min(1,dot(unit(a),unit(b)))))*180/Math.PI;
const mix=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));

export function measureRoad(input){
  const points=cleanPoints(input),stations=[0];
  for(let i=1;i<points.length;i++)stations.push(stations.at(-1)+distance(points[i-1],points[i]));
  const length=stations.at(-1);
  function frame(station,sign=1){
    station=clamp(station,0,length);
    let step=stations.findIndex((v,i)=>i>0&&(sign>0?v>station+1e-8:v>=station-1e-8));
    if(step<1)step=stations.length-1;
    const span=stations[step]-stations[step-1];
    const at=mix(points[step-1],points[step],clamp((station-stations[step-1])/span,0,1));
    return {at,step,direction:unit(delta(points[step],points[step-1])).map(v=>v*sign)};
  }
  function project(at,step){
    const a=points[step-1],b=points[step],d=delta(b,a),span=stations[step]-stations[step-1];
    const fraction=clamp(dot(delta(at,a),d)/(span*span),0,1);
    return stations[step-1]+fraction*span;
  }
  function section(start,end){
    return [frame(start).at,...points.filter((_,i)=>stations[i]>start+1e-8&&stations[i]<end-1e-8),frame(end,-1).at];
  }
  return {points,stations,length,frame,project,section};
}

// Locate the continuous intervals of a centerline inside a small junction disk.
// A short terminal wholly inside the disk contributes no outgoing arm.
function insideIntervals(route,at,radius){
  const intervals=[];
  for(let i=1;i<route.points.length;i++){
    const a=delta(route.points[i-1],at),d=delta(route.points[i],route.points[i-1]);
    const aa=dot(d,d),bb=2*dot(a,d),cc=dot(a,a)-radius*radius;
    const disc=bb*bb-4*aa*cc;if(disc<0||aa<1e-10)continue;
    const lower=Math.max(0,(-bb-Math.sqrt(disc))/(2*aa)),upper=Math.min(1,(-bb+Math.sqrt(disc))/(2*aa));
    if(upper<lower)continue;
    const span=route.stations[i]-route.stations[i-1],start=route.stations[i-1]+span*lower,end=route.stations[i-1]+span*upper;
    if(intervals.length&&start<=intervals.at(-1).end+.015)intervals.at(-1).end=end;
    else intervals.push({start,end});
  }
  return intervals;
}

export function canonicalizeJunctions(roads,junctions,minimumApproaches=3){
  const routes=Object.entries(roads).flatMap(([kind,items])=>items.map(points=>({kind,...measureRoad(points)})));
  return junctions.flatMap(junction=>{
    const contacts=junction.contacts??junction.legs;
    const radius=Math.max(1.5,...contacts.map(c=>distance(c.at,junction.at)+.3));
    const legs=[];
    for(const routeId of new Set(contacts.map(c=>c.route))){
      const route=routes[routeId];
      const stations=contacts.filter(c=>c.route===routeId).map(c=>route.project(c.at,c.step));
      for(const interval of insideIntervals(route,junction.at,radius)){
        const hits=stations.filter(s=>s>=interval.start-.15&&s<=interval.end+.15);
        if(!hits.length)continue;
        const station=hits.sort((a,b)=>distance(route.frame(a).at,junction.at)-distance(route.frame(b).at,junction.at))[0];
        for(const [sign,boundary] of [[-1,interval.start],[1,interval.end]]){
          const outside=sign>0?route.length-boundary:boundary;
          if(outside<.12)continue;
          const probe=route.frame(boundary+sign*Math.min(2,outside),sign).at;
          const direction=unit(delta(probe,junction.at)),frame=route.frame(station,sign);
          const leg={route:routeId,kind:route.kind,step:frame.step,sign,at:frame.at,direction,station};
          const existing=legs.find(l=>l.route===routeId&&l.sign===sign&&angle(l.direction,direction)<25);
          if(!existing)legs.push(leg);
        }
      }
    }
    // A physically coincident outward arm can be reported by two overlapping
    // routes. Prefer the route with the longer usable approach.
    const distinct=[];
    const priority={coastal:6,riverbank:6,main:5,major:4,minor:2,oneway:1};
    for(const leg of legs.sort((a,b)=>priority[b.kind]-priority[a.kind]||a.route-b.route||a.sign-b.sign)){
      const duplicate=distinct.find(other=>angle(other.direction,leg.direction)<6&&distance(other.at,leg.at)<.35);
      if(!duplicate)distinct.push(leg);
    }
    if(distinct.length<minimumApproaches)return [];
    const directions=[],axes=[];
    for(const leg of distinct){
      if(!directions.some(d=>Math.abs(dot(d,leg.direction))>.985))directions.push(leg.direction);
      if(!axes.some(axis=>axis.route===leg.route&&Math.abs(dot(axis.direction,leg.direction))>.985))axes.push({kind:leg.kind,route:leg.route,direction:leg.direction});
    }
    return [{at:junction.at,directions,axes,approaches:distinct.map(l=>l.direction),legs:distinct}];
  });
}

export function attachApproachLengths(junctions,roads){
  const routes=Object.values(roads).flat().map(measureRoad),stations=routes.map(()=>[]);
  for(const junction of junctions)for(const leg of junction.legs){
    leg.station??=routes[leg.route].project(leg.at,leg.step);
    stations[leg.route].push({junction,station:leg.station});
  }
  for(const junction of junctions)for(const leg of junction.legs){
    const route=routes[leg.route],remaining=leg.sign>0?route.length-leg.station:leg.station;
    const next=stations[leg.route].reduce((min,other)=>{
      const gap=(other.station-leg.station)*leg.sign;
      return other.junction!==junction&&gap>.1?Math.min(min,gap):min;
    },Infinity);
    leg.available=Math.min(remaining,next/2,26);
  }
  return junctions;
}
