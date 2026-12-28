import {geometryPath} from '../parks/large-park-diagrams.js';

// Each tile has its own metric viewBox. No reprojected or rasterized streets.
export function corridorAtlas(report){
  const {before,after}=report;
  const sites=[...before.conflicts,...after.conflicts];
  const total=Math.max(1,Math.ceil(sites.length/3));
  const panels=sites.map((c,i)=>{
    const [x,y]=c.at;
    const extent=Math.max(32,...c.geometry.coordinates[0].map(p=>Math.hypot(p[0]-x,p[1]-y)+8));
    const layer=(i<before.conflicts.length?before:after).corridors.filter(p=>c.roads.includes(p.id)).map(p=>
      '<path fill="#8b9fad" fill-rule="evenodd" d="'+geometryPath(p.geometry)+'"/>').join('');
    const source=i<before.conflicts.length?'before':'after';
    const color=c.kind==='clearance'?'#f79300':'#d51c4b';
    return '<g transform="translate('+((i%3)*380)+' '+(Math.floor(i/3)*400)+')"><text x="10" y="19" font-size="13">'+source+' '+c.kind+' / '+c.roads.join(' + ')+' / '+c.area.toFixed(2)+' m²</text>'+
      '<svg x="10" y="28" width="360" height="360" viewBox="'+[x-extent,y-extent,extent*2,extent*2].join(' ')+'"><rect x="'+(x-extent)+'" y="'+(y-extent)+'" width="'+extent*2+'" height="'+extent*2+'" fill="#eeeae2"/>'+layer+
      '<path d="'+geometryPath(c.geometry)+'" fill="'+color+'" stroke="'+color+'" stroke-width=".18" fill-rule="evenodd"/></svg></g>';
  });
  return '<svg xmlns="http://www.w3.org/2000/svg" width="1140" height="'+total*400+'">'+panels.join('')+'</svg>';
}
