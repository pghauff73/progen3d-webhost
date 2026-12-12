import {T,makeView} from './display.js';
const el=id=>document.getElementById(id),sample=el('sample'),algorithm=el('algorithm');
const examples=[
 ['Canopy · ASCII PLY','tree_canopy_ascii_ply_v1.ply',0],
 ['Tapered trunk · PLY','tapered_primary_woody_axis_ascii_ply_v1.ply',1],
 ['Three-axis tree · PLY','segmented_three_axis_tree_ascii_ply_v1.ply',2],
 ['Little-endian PLY','tree_canopy_binary_little_endian_ply_v1.ply',0],
 ['Big-endian PLY','tree_canopy_binary_big_endian_ply_v1.ply',0],
 ['Canopy · LAS 1.4','tree_canopy_las_1_4_format_6.las',0]];
examples.forEach(([label],i)=>sample.add(new Option(label,i)));
let view,worker=null,serial=0,timer,file=null,raw,shape;
try{view=makeView(el('stage'))}catch{el('stage').classList.add('failed')}
function status(msg,bad=false){el('status').textContent=msg;el('status').classList.toggle('bad',bad)}
const project=p=>new T.Vector3(p[0],p[2],-p[1]);
function show(result){
  if(!view)return;
  const group=new T.Group();raw=new T.Group();shape=new T.Group();group.add(raw,shape);
  const positions=[],colors=[],bounds=new T.Box3();
  for(const p of result.points||[]){
    const v=project(p);positions.push(v.x,v.y,v.z);bounds.expandByPoint(v);
    const c=new T.Color(p[3]==='Woody'?0xffc990:p[3]==='Foliage'?0xbcf09a:0xa8c6e1);
    colors.push(c.r,c.g,c.b);
  }
  if(positions.length){
    const geom=new T.BufferGeometry();geom.setAttribute('position',new T.Float32BufferAttribute(positions,3));
    geom.setAttribute('color',new T.Float32BufferAttribute(colors,3));
    raw.add(new T.Points(geom,new T.PointsMaterial({size:Math.max(.008,bounds.getSize(new T.Vector3()).length()*.016),vertexColors:true})));
  }
  if(result.cells?.length){
    const edge=result.voxelSize,geom=new T.BoxGeometry(edge,edge,edge);
    for(const c of result.cells){const cell=new T.Mesh(geom,new T.MeshStandardMaterial({color:0x83b18c,transparent:true,opacity:.24,depthWrite:false}));
      cell.position.copy(project(c));shape.add(cell)}
  }
  for(const seg of result.cylinders||[]){
    const a=project(seg.start),b=project(seg.end),d=b.clone().sub(a);
    const cyl=new T.Mesh(new T.CylinderGeometry(seg.radius,seg.radius,d.length(),14),new T.MeshStandardMaterial({color:[0x99734c,0x9e915c,0x6b9969][seg.axis%3]}));
    cyl.position.copy(a).lerp(b,.5);cyl.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),d.normalize());shape.add(cyl);
  }
  view.replace(group);raw.visible=el('points').getAttribute('aria-pressed')==='true';
  shape.visible=el('model').getAttribute('aria-pressed')==='true';view.draw();
}
for (const key of ['model','points']) el(key).onclick=()=>{
  const button=el(key),enabled=button.getAttribute('aria-pressed')!=='true';button.setAttribute('aria-pressed',String(enabled));
  const group=key==='model'?shape:raw;if(group){group.visible=enabled;view.draw()}
};
el('fit').onclick=()=>view?.fit();
function terminate(){clearTimeout(timer);if(worker){worker.terminate();worker=null}}
function clearResult(){el('qsmBox').hidden=true;el('qsm').value='';el('metrics').textContent='';el('decoder').textContent='';el('hash').textContent='';el('issues').replaceChildren();show({})}
function display(result,name){
  show(result);el('qsmBox').hidden=!result.qsm;el('qsm').value=result.qsm||'';const n=result.points?.length??0;
  const issues=result.issues||[],verdict=result.accepted?'Accepted':'Withheld';
  status(verdict+' · '+name+' · '+n+' decoded points'+(!result.accepted&&issues.length?' · '+issues[0]:''),!result.accepted);
  const summary=[];
  if(result.cells)summary.push(result.cells.length+' occupied cells','holdout recall '+(100*result.holdoutRecall).toFixed(0)+'%');
  if(result.axes)summary.push(result.axes+' '+(result.axes===1?'axis':'axes'),result.cylinders.length+' cylinders');
  if(result.connections!=null)summary.push(result.connections+' connections','maximum branch order '+result.branchOrder);
  if(result.acceptedCandidates!=null)summary.push(result.acceptedCandidates+' / '+result.candidates+' candidates accepted','minimum assignment agreement '+(100*result.agreement).toFixed(1)+'%');
  el('metrics').textContent=summary.join(' · ');
  el('decoder').textContent=result.decoder||'Input could not be decoded.';
  el('hash').textContent=result.sha256?'SHA-256 '+result.sha256:'';
  el('issues').replaceChildren(...issues.map(msg=>{const li=document.createElement('li');li.textContent=msg;return li}));
}
async function run(){
  const ticket=++serial;terminate();clearResult();status('Reading input…');
  try{
    const local=sample.value==='local',name=local?file.name:examples[+sample.value][1];
    if(local&&file.size>2097152)throw Error('The document exceeds the 2 MiB mobile limit.');
    let bytes;
    if(local) bytes=await file.arrayBuffer();
    else {const r=await fetch('fixtures/'+name);if(!r.ok)throw Error('Sample unavailable.');bytes=await r.arrayBuffer()}
    if(ticket!==serial)return;
    const head=new TextDecoder().decode(new Uint8Array(bytes,0,Math.min(bytes.byteLength,4)));
    const las=head==='LASF';
    if(!las&&!head.startsWith('ply'))throw Error('Expected a PLY or uncompressed LAS document.');
    status('Reconstructing '+name+'…');
    worker=new Worker('./plant-worker.js',{type:'module'});
    timer=setTimeout(()=>{if(ticket===serial){terminate();status('Stopped after the 25-second mobile computation limit.',true)}},25000);
    worker.onmessage=({data})=>{if(ticket!==serial)return;terminate();if(data.error)status(data.error,true);else display(data.result,name)};
    worker.onerror=e=>{if(ticket===serial){terminate();status(e.message||'Worker could not start.',true)}};
    worker.postMessage({bytes,las,target:algorithm.selectedIndex,unit:el('units').selectedIndex},[bytes]);
  }catch(e){if(ticket===serial){terminate();status(e.message,true)}}
}
sample.onchange=()=>{if(sample.value!=='local'){algorithm.selectedIndex=examples[+sample.value][2];el('units').selectedIndex=0}run()};
el('upload').onchange=e=>{const picked=e.target.files[0];if(!picked)return;file=picked;
  let option=sample.querySelector('[value="local"]');if(!option){option=new Option('Local document','local');sample.add(option)}
  option.textContent=file.name;sample.value='local';e.target.value='';run()};
algorithm.onchange=run;el('units').onchange=run;el('run').onclick=run;
window.addEventListener('pagehide',terminate);run();

el('saveQsm').onclick=()=>{
  const json=el('qsm').value;if(!json)return;
  const link=document.createElement('a');
  if(location.hostname==='catalog.progen3d.invalid') {location.href='https://catalog.progen3d.invalid/export-qsm';return}
  const url=URL.createObjectURL(new Blob([json],{type:'application/json'}));
  link.href=url;link.download='progen3d-woody-graph.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
};
