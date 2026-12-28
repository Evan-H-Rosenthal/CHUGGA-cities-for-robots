import { containsPoint, line, point } from '../geometry/geometry.js';
import { constrainedLandscapeSpline, landscapeRoute } from './landscape-paths.js';
import { distance, mix } from './landscape-rooms.js';

const directions=[[1,0],[1,1],[0,1],[-1,1],[-1,0],[-1,-1],[0,-1],[1,-1]];
class MinQueue {
  data=[];
  push(item){const heap=this.data;let i=heap.length;heap.push(item);while(i){const p=(i-1)>>1;if(heap[p].priority<=item.priority)break;heap[i]=heap[p];i=p;}heap[i]=item;}
  pop(){const heap=this.data,first=heap[0],last=heap.pop();if(heap.length){let i=0;while(i*2+1<heap.length){let j=i*2+1;if(j+1<heap.length&&heap[j+1].priority<heap[j].priority)j++;if(last.priority<=heap[j].priority)break;heap[i]=heap[j];i=j;}heap[i]=last;}return first;}
}

// Eight heading states on the physical grid. Length, turning, composition and
// landscape transition costs are positive. Exact geometry is checked later.
export function makeLandscapeRouter(site,domain,masses,concept,{scenic=false}={}){
  if(domain.isEmpty())return ()=>null;
  const step=Math.max(2.2,site.step),bounds=domain.getEnvelopeInternal(),cols=Math.ceil((bounds.getMaxX()-bounds.getMinX())/step),rows=Math.ceil((bounds.getMaxY()-bounds.getMinY())/step);
  const start=[bounds.getMinX(),bounds.getMinY()],has=containsPoint(domain),onMeadow=masses.meadow.isEmpty()?()=>false:containsPoint(masses.meadow),onCanopy=masses.canopy.isEmpty()?()=>false:containsPoint(masses.canopy);
  const cells=new Array(cols*rows);
  for(let y=0;y<rows;y++)for(let x=0;x<cols;x++){
    const at=[start[0]+(x+0.5)*step,start[1]+(y+0.5)*step],p=point(at);
    if(!has(p))continue;
    const meadow=onMeadow(p),canopy=onCanopy(p),waterDistance=masses.water.isEmpty()?Infinity:masses.water.distance(p);
    let cost=1+(meadow?(concept==='civic-destination'?0.3:1.7):0)+(canopy?(scenic?-0.22:0.14):0);
    if(concept==='lake-centered'&&waterDistance>3&&waterDistance<15)cost-=0.28;
    if(scenic&&!canopy)cost+=0.45;
    cells[y*cols+x]={at,x,y,h:site.field(at),cost:Math.max(0.55,cost),neighbors:null};
  }
  function neighbors(index){
    const cell=cells[index];if(cell.neighbors)return cell.neighbors;
    return cell.neighbors=directions.flatMap(([dx,dy],heading)=>{
      const x=cell.x+dx,y=cell.y+dy;if(x<0||y<0||x>=cols||y>=rows)return [];
      const next=y*cols+x,other=cells[next];if(!other)return [];
      if(dx&&dy&&(!cells[cell.y*cols+x]||!cells[y*cols+cell.x]))return [];
      if(!has(point(mix(cell.at,other.at,0.5))))return [];
      return [{index:next,heading,length:step*Math.hypot(dx,dy)}];
    });
  }
  function nearest(at){
    const gx=Math.floor((at[0]-start[0])/step),gy=Math.floor((at[1]-start[1])/step),found=[];
    for(let y=Math.max(0,gy-3);y<=Math.min(rows-1,gy+3);y++)for(let x=Math.max(0,gx-3);x<=Math.min(cols-1,gx+3);x++){const i=y*cols+x,c=cells[i];if(c)found.push({i,d:distance(at,c.at)});}
    return found.sort((a,b)=>a.d-b.d).slice(0,12).find(c=>domain.covers(line([at,cells[c.i].at])))?.i;
  }
  return function route(from,to,{formal=false}={}){
    if(distance(from,to)<0.04||!domain.covers(point(from))||!domain.covers(point(to)))return null;
    const direct=line([from,to]);
    if(formal&&domain.covers(direct))return {centerline:direct,style:'formal-axis'};
    const a=nearest(from),b=nearest(to);
    if(a===undefined||b===undefined)return landscapeRoute({from,to,domain});
    const count=cells.length*8,g=new Float64Array(count).fill(Infinity),previous=new Int32Array(count).fill(-1),queue=new MinQueue();
    for(let h=0;h<8;h++){const id=a*8+h;g[id]=0;queue.push({id,cost:0,priority:distance(cells[a].at,to)*0.55});}
    let end=-1,visits=0;
    while(queue.data.length&&visits++<count*2){
      const {id,cost}=queue.pop();if(cost!==g[id])continue;
      const index=id>>3,heading=id%8,cell=cells[index];if(index===b){end=id;break;}
      for(const neighbor of neighbors(index)){
        const turn=Math.min(Math.abs(heading-neighbor.heading),8-Math.abs(heading-neighbor.heading));
        if(turn>2)continue;
        const other=cells[neighbor.index],next=neighbor.index*8+neighbor.heading;
        const candidate=cost+neighbor.length*(cell.cost+other.cost)/2+turn*turn*step*0.45+Math.abs(other.h-cell.h)*step*0.8;
        if(candidate>=g[next])continue;
        g[next]=candidate;previous[next]=id;queue.push({id:next,cost:candidate,priority:candidate+distance(other.at,to)*0.55});
      }
    }
    if(end>=0){
      const points=[to];for(let state=end;state>=0;state=previous[state])points.push(cells[state>>3].at);points.push(from);points.reverse();
      // Remove straight grid stations and shortcut only a short local run;
      // preserve larger landscape detours selected by the cost field.
      const reduced=[points[0]];
      for(let i=1;i<points.length-1;i++){
        const a=reduced.at(-1),b=points[i],c=points[i+1],ab=b.map((v,k)=>v-a[k]),bc=c.map((v,k)=>v-b[k]);
        if(Math.abs(ab[0]*bc[1]-ab[1]*bc[0])>0.01)reduced.push(b);
      }
      reduced.push(to);
      const curve=line(constrainedLandscapeSpline(reduced,domain));
      if(curve.isSimple()&&domain.covers(curve)&&curve.getLength()<distance(from,to)*2.2+12)
        return {centerline:curve,style:'heading-cost-field',searchVisits:visits};
    }
    return landscapeRoute({from,to,domain});
  };
}

// Exploratory orientation is supplied by a smoothly warped line field. This
// traces a candidate through the canopy; a caller must connect both ends and
// validate the entire buffered path before accepting it.
export function traceWoodlandField(site,masses,start,goal,domain){
  const coords=[start],axis=site.axis;let at=start,heading=Math.atan2(goal[1]-start[1],goal[0]-start[0]);
  const steps=Math.min(36,Math.ceil(distance(start,goal)/2)+8);
  for(let i=0;i<steps;i++){
    if(distance(at,goal)<4)break;
    const wanted=Math.atan2(goal[1]-at[1],goal[0]-at[0]),warp=site.field(at)*0.95;
    const orientation=Math.atan2(axis[1],axis[0])+warp;
    const axial=[Math.cos(orientation),Math.sin(orientation)];
    const sign=Math.cos(wanted)*axial[0]+Math.sin(wanted)*axial[1]<0?-1:1;
    const desired=Math.atan2(0.65*Math.sin(wanted)+0.35*sign*axial[1],0.65*Math.cos(wanted)+0.35*sign*axial[0]);
    const delta=Math.atan2(Math.sin(desired-heading),Math.cos(desired-heading));heading+=Math.max(-0.4,Math.min(0.4,delta));
    const next=[at[0]+2*Math.cos(heading),at[1]+2*Math.sin(heading)];
    if(!domain.covers(line([at,next])))return null;coords.push(next);at=next;
  }
  coords.push(goal);const geometry=line(constrainedLandscapeSpline(coords,domain));
  return geometry.isSimple()&&domain.covers(geometry)&&geometry.getLength()<distance(start,goal)*1.7+5?{centerline:geometry,style:'warped-tensor-guidance'}:null;
}
