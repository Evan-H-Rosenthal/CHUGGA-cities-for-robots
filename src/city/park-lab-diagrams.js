import {geometryPath} from './large-park-diagrams.js';
import {readGeometry} from './semantics/geometry.js';
export const titles={original:'Original Warped Tensor',constrained:'Landscape-Constrained Tensor'};
const colors={primary:'#f9f4e6',secondary:'#fffdf7',entrance:'#d6af81',connection:'#d6af81'};
export function planMarkup(site,result){
  const shape=readGeometry(site.boundary),e=shape.getEnvelopeInternal(),x=e.getMinX()-5,y=e.getMinY()-5,w=e.getWidth()+10,h=e.getHeight()+10,scale=w>120?20:10;
  const p=(g,fill,stroke='',width=0)=>'<path d="'+geometryPath(g)+'" fill="'+fill+'" fill-rule="evenodd" stroke="'+stroke+'" stroke-width="'+width+'"/>';
  const gates=site.entrances.map(g=>g.threshold??g.pathProbe).filter(a=>Array.isArray(a)&&a.length===2&&a.every(Number.isFinite));
  const parts=[p(site.boundary,'#c7d9ad','#66805c',0.3)];
  if(result){
    for(const region of result.regions)parts.push(p(region.geometry,['#bcd4a6','#d4e2b8','#aac89b'][region.id%3]));
    parts.push(p(result.protectedLandscape,'#89ac70'),p(result.water,'#9bcee7'));
    for(const path of result.paths)parts.push(p(path.surface,colors[path.kind],'#9d9b85',0.1));
  }
  for(const [gx,gy] of gates)parts.push('<circle cx="'+gx+'" cy="'+gy+'" r="0.8" fill="#a45b38"/>');
  parts.push('<rect x="'+(x+2)+'" y="'+(y+h-3)+'" width="'+scale+'" height=".55" fill="#26352e"/><text x="'+(x+2)+'" y="'+(y+h-4)+'" font-size="2" fill="#26352e">'+scale+' m</text>');
  return {viewBox:[x,y,w,h].join(' '),markup:parts.join('')};
}
export function comparisonSvg(site,results){
  const result=Object.entries(titles).filter(([key])=>results[key]);
  const escape=value=>String(value).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  return '<svg xmlns="http://www.w3.org/2000/svg" width="1240" height="505" viewBox="0 0 1240 505"><rect width="1240" height="505" fill="#faf9f4"/>'+result.map(([key,title],i)=>{
    const plan=planMarkup(site,results[key]);
    return '<text x="'+(20+i*610)+'" y="24" font-size="16" font-family="Arial">'+escape(site.id)+' · '+title+' · seed '+escape(results[key].seed)+'</text><svg x="'+(20+i*610)+'" y="40" width="590" height="445" viewBox="'+plan.viewBox+'">'+plan.markup+'</svg>';
  }).join('')+'</svg>';
}
