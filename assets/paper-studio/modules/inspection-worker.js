// Y-up camera basis shared by both lenses, the GPU and touch picking.
const TAU = 2 * Math.PI;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo,v));
const dot3 = (a,b) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const angleDelta = (from,to) => Math.atan2(Math.sin(to-from),Math.cos(to-from));
function basis(yaw,pitch) {
  const c=Math.cos(yaw),s=Math.sin(yaw),u=Math.cos(pitch),v=Math.sin(pitch);
  return {right:[c,0,-s],up:[-s*v,u,-c*v],eye:[s*u,v,c*u]};
}
function makeBounds(lo,hi) {
  const half=hi.map((v,i)=>(v-lo[i])/2);
  return {lo,hi,half,center:lo.map((v,i)=>v+half[i]),radius:Math.max(Math.hypot(...half),1e-7)};
}
function itemBounds(item) {
  const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
  const stride=item.mesh?8:3,points=item.mesh||item.vertices;
  for(let i=0;i<points.length;i+=stride)for(let axis=0;axis<3;axis++){
    const v=points[i+axis];lo[axis]=Math.min(lo[axis],v);hi[axis]=Math.max(hi[axis],v);
  }
  return makeBounds(lo,hi);
}
function rangeBounds(boxes,first,end) {
  if(end===first+1)return boxes[first];
  const lo=boxes[first].lo.slice(),hi=boxes[first].hi.slice();
  for(let i=first+1;i<end;i++)for(let axis=0;axis<3;axis++){
    lo[axis]=Math.min(lo[axis],boxes[i].lo[axis]);hi[axis]=Math.max(hi[axis],boxes[i].hi[axis]);
  }
  return makeBounds(lo,hi);
}
function projectedHalf(box,axis) {
  return box.half[0]*Math.abs(axis[0])+box.half[1]*Math.abs(axis[1])+box.half[2]*Math.abs(axis[2]);
}
// One active viewport and its planning worker share the same optical context.
// The unset lens preserves the original 45-degree vertical field of view.
const defaultLensTan=Math.tan(45*Math.PI/360);
let lensTan=defaultLensTan;
function cameraLensForFocalLength(millimetres){
  if(millimetres===null||millimetres===undefined)
    return {focalLengthMm:null,tan:defaultLensTan,fieldOfViewDegrees:45};
  if(!Number.isFinite(millimetres)||millimetres<20||millimetres>100)
    throw new RangeError('Lens must be between 20 and 100 mm.');
  // A 24 mm sensor height defines the displayed full-frame-equivalent lens.
  const tan=12/millimetres;
  return {focalLengthMm:millimetres,tan,fieldOfViewDegrees:2*Math.atan(tan)*180/Math.PI};
}
const perspectiveNearRatio=.0001;
function boxCorners(box){
  const points=[];
  for(const x of [box.lo[0],box.hi[0]])for(const y of [box.lo[1],box.hi[1]])for(const z of [box.lo[2],box.hi[2]])points.push([x,y,z]);
  return points;
}
function frameHalf(box,yaw,pitch,aspect,projection='orthographic') {
  const b=basis(yaw,pitch);
  if(projection==='perspective'){
    // The nearest corner may also be the widest. Enforce the frustum
    // inequality separately at each corner, including its signed depth.
    let half=Math.max(1e-6,box.radius*.035);
    for(const p of boxCorners(box)){
      const v=p.map((x,i)=>x-box.center[i]);
      const span=Math.max(Math.abs(dot3(v,b.up)),Math.abs(dot3(v,b.right))/aspect);
      half=Math.max(half,lensTan*dot3(v,b.eye)+1.23*span);
    }
    return Math.max(half,1.01*lensTan*projectedHalf(box,b.eye));
  }
  return 1.23*Math.max(projectedHalf(box,b.up),projectedHalf(box,b.right)/aspect,box.radius*.035,1e-6);
}
// Positive depth runs from the eye into the scene. Projection, clipping,
// screen-space labels and the picking ray all use this description.
function viewLens(cam,aspect,projection,box,range){
  const axes=basis(cam.yaw,cam.pitch),perspective=projection==='perspective';
  const distance=cam.half/lensTan,delta=box.center.map((v,i)=>v-cam.center[i]);
  const middle=distance-dot3(delta,axes.eye),extent=projectedHalf(box,axes.eye);
  const margin=Math.max(box.radius*.025,distance*1e-6);
  const near=perspective?Math.max(distance*perspectiveNearRatio,middle-extent-margin):0;
  const far=perspective?Math.max(near*1.01,middle+extent+box.radius*2+margin):2*range;
  return {axes,perspective,center:cam.center,half:cam.half,aspect,distance:perspective?distance:range,near,far,tan:lensTan};
}
function projectPoint(lens,p){
  const v=p.map((x,i)=>x-lens.center[i]);
  const z=lens.distance-dot3(v,lens.axes.eye);
  if(z<lens.near||z>lens.far)return null;
  const h=lens.perspective?z*(lens.tan??lensTan):lens.half;
  return [.5+.5*dot3(v,lens.axes.right)/(lens.aspect*h),.5-.5*dot3(v,lens.axes.up)/h];
}
function projectBox(lens,box){
  const mid=lens.distance-dot3(box.center.map((v,i)=>v-lens.center[i]),lens.axes.eye);
  const extent=projectedHalf(box,lens.axes.eye);
  if(mid+extent<lens.near||mid-extent>lens.far)return null;
  // The near plane may cut an edge between two corners. Reserve the
  // viewport conservatively instead of placing tools on the clipped part.
  if(mid-extent<lens.near)return [0,0,1,1];
  const pts=boxCorners(box).map(p=>projectPoint(lens,p)).filter(Boolean);
  if(!pts.length)return null;
  const x=pts.map(p=>p[0]),y=pts.map(p=>p[1]);
  return [Math.min(...x),Math.min(...y),Math.max(...x),Math.max(...y)];
}
// Ray/box interval is shared by the picking broad phase and the visibility estimate.
function boxInterval(origin,dir,box) {
  let entry=-Infinity,exit=Infinity;
  for(let k=0;k<3;k++){
    if(Math.abs(dir[k])<1e-10){if(origin[k]<box.lo[k]||origin[k]>box.hi[k])return null;continue}
    const a=(box.lo[k]-origin[k])/dir[k],b=(box.hi[k]-origin[k])/dir[k];
    entry=Math.max(entry,Math.min(a,b));exit=Math.min(exit,Math.max(a,b));
    if(exit<entry)return null;
  }
  return exit>=0?[entry,exit]:null;
}
function visibility(boxes,first,end,eye) {
  const samples=Math.min(3,end-first);let clear=0;
  for(let i=0;i<samples;i++){
    const index=first+Math.floor((end-first)*(i+.5)/samples),part=boxes[index],p=part.center;
    const front=boxInterval(p,eye,part)[1];let blocked=false;
    for(let j=0;j<boxes.length;j++){
      if(j>=first&&j<end)continue;
      const hit=boxInterval(p,eye,boxes[j]);
      if(hit&&hit[1]>front+part.radius*1e-5){blocked=true;break}
    }
    if(!blocked)clear++;
  }
  return clear/samples;
}
// Use a few actual surface rays for small assemblies. A centre ray alone can
// miss an exposed edge of a header or the top of a closely spaced fin.
function sampledExposure(items,boxes,index,box,yaw,pitch,travel,projection,scene){
  const axes=basis(yaw,pitch),w=projectedHalf(box,axes.right),h=projectedHalf(box,axes.up);
  const cam={center:box.center,yaw,pitch,half:1,depthRange:travel};
  if(projection==='perspective'){
    cam.half=frameHalf(box,yaw,pitch,1,projection);cam.lens=viewLens(cam,1,projection,scene,travel);
  }
  let valid=0,clear=0;
  for(const x of [-.78,0,.78])for(const y of [-.78,0,.78]){
    const nx=cam.lens?x:x*w,ny=cam.lens?y:y*h;
    if(pickPart(items,boxes,index,index+1,cam,1,nx,ny)!==index)continue;
    valid++;
    if(pickPart(items,boxes,0,items.length,cam,1,nx,ny)===index)clear++;
  }
  return clear/Math.max(1,valid);
}
function chooseView(box,boxes,first,end,oldYaw,isolated=false,items=null,oldPitch=.4,projection='orthographic'){
  let bestScore=-Infinity,best;
  const exact=!isolated&&items&&items.length<=96&&end===first+1&&!items.some(item=>item.mesh);
  const scene=exact?rangeBounds(boxes,0,boxes.length):null,travel=scene?4*scene.radius:0;
  const candidates=[[oldYaw,oldPitch]];
  for(const elevation of [.32,.72,-.28])for(let i=0;i<8;i++)candidates.push([.32+i*TAU/8,elevation]);
  // Axis-aligned assemblies often leave a narrow sightline along a row.
  for(let i=0;i<4;i++)candidates.push([i*TAU/4,.12]);
  for(const [yaw,pitch] of candidates){
    const b=basis(yaw,pitch);
    const exposure=isolated?1:visibility(boxes,first,end,b.eye);
    const area=projectedHalf(box,b.right)*projectedHalf(box,b.up)/(box.radius**2);
    const visible=exact?sampledExposure(items,boxes,first,box,yaw,pitch,travel,projection,scene):exposure;
    const score=3.4*visible+.32*exposure+.6*area-.12*Math.abs(angleDelta(oldYaw,yaw))/Math.PI
      -.08*Math.abs(pitch-oldPitch)-.05*Math.max(0,-pitch);
    if(score>bestScore){bestScore=score;best={yaw,pitch}}
  }
  return best;
}
// Intersect projected triangles. The orthographic ray travels from the camera
// towards the model, so larger eye-axis depth is nearer the user.
function pickPart(items,boxes,first,end,camera,aspect,nx,ny) {
  const lens=camera.lens,b=lens?.axes||basis(camera.yaw,camera.pitch),perspective=!!lens?.perspective;
  const distance=lens?.distance??camera.depthRange,near=lens?.near??0,far=lens?.far??2*distance;
  const wx=nx*camera.half*aspect,wy=ny*camera.half;
  const rayTan=lens?.tan??lensTan;
  const sx=nx*aspect*rayTan,sy=ny*rayTan;
  const ox=perspective?sx*near:wx,oy=perspective?sy*near:wy;
  const origin=camera.center.map((v,i)=>v+ox*b.right[i]+oy*b.up[i]+(distance-near)*b.eye[i]);
  const direction=b.eye.map((x,i)=>-x+(perspective?sx*b.right[i]+sy*b.up[i]:0));
  let winner=-1,best=-Infinity;
  for(let i=first;i<end;i++){
    if(camera.visibleParts&&!camera.visibleParts.has(i))continue;
    if(!boxInterval(origin,direction,boxes[i]))continue;
    const item=items[i],stream=item.mesh||item.vertices,stride=item.mesh?8:3;
    const point=index=>{
      const at=index*stride,p=[stream[at]-camera.center[0],stream[at+1]-camera.center[1],stream[at+2]-camera.center[2]];
      const z=dot3(p,b.eye),d=distance-z;
      return [dot3(p,b.right)-(perspective?sx*d:wx),dot3(p,b.up)-(perspective?sy*d:wy),z];
    };
    const projected=item.mesh?null:Array.from({length:8},(_,v)=>point(v));
    function hit(j,k,l){
      const A=projected?.[j]??point(j),B=projected?.[k]??point(k),C=projected?.[l]??point(l);
      const x=B[0]-A[0],y=B[1]-A[1],u=C[0]-A[0],v=C[1]-A[1],det=x*v-y*u;
      if(Math.abs(det)<1e-12*Math.max(1e-16,boxes[i].radius**2))return;
      const s=(A[1]*u-A[0]*v)/det,t=(A[0]*y-A[1]*x)/det;
      if(s< -1e-8||t< -1e-8||s+t>1.00000001)return;
      const depth=A[2]+s*(B[2]-A[2])+t*(C[2]-A[2]);
      if(distance-depth>=near&&distance-depth<=far&&depth>best){best=depth;winner=i}
    }
    if(item.mesh){
      for(let vertex=0;vertex<stream.length/8;vertex+=3)hit(vertex,vertex+1,vertex+2);
    }else for(const [a,b,c,d] of faces){hit(a,b,c);hit(a,c,d)}

  }
  return winner;
}
function viewTransition(start,goal,t) {
  return viewTransitionAt(start,goal,t*t*(3-2*t));
}
function transitionZoomBump(start,goal){
  return goal.zoomBump??.12*Math.hypot(...start.center.map((x,i)=>x-goal.center[i]));
}
function viewTransitionAt(start,goal,u) {
  const bump=transitionZoomBump(start,goal);
  return {center:start.center.map((x,i)=>x+(goal.center[i]-x)*u),
    yaw:start.yaw+angleDelta(start.yaw,goal.yaw)*u,pitch:start.pitch+(goal.pitch-start.pitch)*u,
    half:Math.exp(Math.log(start.half)*(1-u)+Math.log(goal.half)*u)+bump*Math.sin(Math.PI*u)};
}

// The worker certifies this curve. Playback evaluates exactly the same function.
function inspectionMix(a,b,t){return a.map((x,i)=>x+(b[i]-x)*t)}
function inspectionEye(p){
  const axis=basis(p.yaw,p.pitch).eye;
  return p.center.map((x,i)=>x+axis[i]*p.half/lensTan);
}
function inspectionPose(path,t){
  const a=path.start,b=path.goal;
  if(t<=0)return a;
  if(t>=1)return b;
  const center=inspectionMix(a.center,b.center,t);
  if(!path.eyes)return {center,yaw:a.yaw+angleDelta(a.yaw,b.yaw)*t,
    pitch:a.pitch+(b.pitch-a.pitch)*t,half:Math.exp(Math.log(a.half)*(1-t)+Math.log(b.half)*t)};
  const [eye0,control,eye1]=path.eyes;
  const eye=inspectionMix(inspectionMix(eye0,control,t),inspectionMix(control,eye1,t),t);
  const d=eye.map((v,i)=>v-center[i]);
  return {center,yaw:Math.atan2(d[0],d[2]),pitch:Math.atan2(d[1],Math.hypot(d[0],d[2])),half:Math.hypot(...d)*lensTan};
}
function inspectionEase(t){return t*t*t*(10+t*(6*t-15))}

const inspectSub=(a,b)=>a.map((v,i)=>v-b[i]);
const inspectCross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
// SAT for a triangle and a line segment swept by an axis-aligned cube. This
// conservatively encloses a finite-radius camera and includes grazing surfaces.
function inspectionSweep(o,d,pad,a,b,c){
  const axes=[[1,0,0],[0,1,0],[0,0,1]],ab=inspectSub(b,a),bc=inspectSub(c,b),ca=inspectSub(a,c);
  const relative=[inspectSub(a,o),inspectSub(b,o),inspectSub(c,o)];
  function apart(n){
    const ends=dot3(n,d),r=Array.isArray(pad)?Math.abs(n[0])*pad[0]+Math.abs(n[1])*pad[1]+Math.abs(n[2])*pad[2]:pad*(Math.abs(n[0])+Math.abs(n[1])+Math.abs(n[2]));
    const p=dot3(n,relative[0]),q=dot3(n,relative[1]),s=dot3(n,relative[2]);
    return Math.min(p,q,s)>Math.max(0,ends)+r||Math.max(p,q,s)<Math.min(0,ends)-r;
  }
  if(axes.some(apart)||apart(inspectCross(ab,bc)))return false;
  for(const axis of axes)if(apart(inspectCross(axis,d)))return false;
  for(const edge of [ab,bc,ca]){
    if(apart(inspectCross(edge,d)))return false;
    for(const axis of axes)if(apart(inspectCross(edge,axis)))return false;
  }
  return true;
}

// An immutable worker-side index over the same world-space triangles the viewport draws.
// Consecutive mesh triangles generally share a surface patch; bound them in small chunks.
function inspectionIndex(surface,offsets,boxes,stride=6){
  const chunks=[];
  function point(i){const n=i*stride;return [surface[n],surface[n+1],surface[n+2]]}
  for(let part=0;part<boxes.length;part++)for(let start=offsets[part];start<offsets[part+1];start+=72){
    const end=Math.min(start+72,offsets[part+1]);
    const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
    for(let n=start;n<end;n++)for(let k=0;k<3;k++){
      const x=surface[n*stride+k];lo[k]=Math.min(lo[k],x);hi[k]=Math.max(hi[k],x);
    }
    chunks.push({start,end,part,lo,hi});
  }
  function branch(entries){
    const box=rangeBounds(entries,0,entries.length);
    if(entries.length<=8)return {...box,entries};
    const span=box.hi.map((v,i)=>v-box.lo[i]),axis=span.indexOf(Math.max(...span));
    entries.sort((a,b)=>(a.lo[axis]+a.hi[axis])-(b.lo[axis]+b.hi[axis]));
    const half=entries.length>>1;
    return {...box,left:branch(entries.slice(0,half)),right:branch(entries.slice(half))};
  }
  const root=branch(chunks);
  function visit(o,d,max,pad,first,end,triangle){
    function touches(box){
      let low=0,high=max;
      for(let k=0;k<3;k++){
        const r=Array.isArray(pad)?pad[k]:pad;
        const a=box.lo[k]-r,b=box.hi[k]+r;
        if(!d[k]){if(o[k]<a||o[k]>b)return false;continue}
        const t0=(a-o[k])/d[k],t1=(b-o[k])/d[k];
        low=Math.max(low,Math.min(t0,t1));high=Math.min(high,Math.max(t0,t1));
        if(low>high)return false;
      }
      return true;
    }
    function walk(node){
      if(!touches(node))return false;
      if(!node.entries)return walk(node.left)||walk(node.right);
      for(const c of node.entries){
        if(c.part<first||c.part>=end||(inspectionVisibleParts&&!inspectionVisibleParts.has(c.part))||!touches(c))continue;
        for(let i=c.start;i<c.end;i+=3)if(triangle(point(i),point(i+1),point(i+2),c.part))return true;
      }
      return false;
    }
    return walk(root);
  }
  // A view imported from a manual orbit can start inside a closed shell.
  // Count distinct forward intersections per part so a triangulated face
  // sharing an edge contributes only once to the parity test.
  function inside(eye,first,end){
    const direction=[1,.371390676,.694725328];
    for(let i=first;i<end;i++){
      if(inspectionVisibleParts&&!inspectionVisibleParts.has(i))continue;
      const b=boxes[i];
      if(!eye.every((v,k)=>v>b.lo[k]&&v<b.hi[k]))continue;
      const hits=[];
      visit(eye,direction,Infinity,0,i,i+1,(a,b,c)=>{
        const hit=inspectionHit(eye,direction,a,b,c);
        if(Number.isFinite(hit)&&hit>=0)hits.push(hit);
        return false;
      });
      hits.sort((a,b)=>a-b);
      const epsilon=Math.max(b.radius*1e-9,1e-12);
      let count=0,last=-Infinity;
      for(const hit of hits)if(hit-last>epsilon){count++;last=hit}
      if(count%2)return true;
    }
    return false;
  }
  function principalAxis(tensor,trace,fraction){
    const diag=tensor.map((row,i)=>row[i]);
    let axis=[0,0,0];axis[diag.indexOf(Math.max(...diag))]=1;
    for(let i=0;i<8&&trace;i++){
      const v=tensor.map(row=>dot3(row,axis)),length=Math.hypot(...v);
      if(!length)break;
      axis=v.map(x=>x/length);
    }
    const dominance=dot3(axis,tensor.map(row=>dot3(row,axis)));
    return trace>0&&dominance>=fraction*trace?axis:null;
  }
  const panelAxes=new Map(),longAxes=new Map();
  function panelNormal(part){
    if(panelAxes.has(part))return panelAxes.get(part);
    // Area-weighted normal tensor. Winding and triangle subdivisions leave
    // the principal axis of a flat panel unchanged.
    const tensor=[[0,0,0],[0,0,0],[0,0,0]];
    let area=0;
    for(let i=offsets[part];i<offsets[part+1];i+=3){
      const a=point(i),ab=inspectSub(point(i+1),a),ac=inspectSub(point(i+2),a);
      const n=inspectCross(ab,ac),weight=Math.hypot(...n);
      if(!weight)continue;
      for(let k=0;k<3;k++)for(let j=0;j<3;j++)tensor[k][j]+=n[k]*n[j]/weight;
      area+=weight;
    }
    const result=principalAxis(tensor,area,.78);
    panelAxes.set(part,result);
    return result;
  }
  function longAxis(part){
    if(longAxes.has(part))return longAxes.get(part);
    // Integrate the first and second position moments on each triangle.
    // Local coordinates preserve precision for geometry far from the origin.
    const origin=boxes[part].center,mean=[0,0,0],moment=[[0,0,0],[0,0,0],[0,0,0]];
    let total=0;
    for(let i=offsets[part];i<offsets[part+1];i+=3){
      const a=inspectSub(point(i),origin),b=inspectSub(point(i+1),origin),c=inspectSub(point(i+2),origin);
      const weight=Math.hypot(...inspectCross(inspectSub(b,a),inspectSub(c,a)));
      const sum=a.map((v,k)=>v+b[k]+c[k]);
      for(let k=0;k<3;k++){
        mean[k]+=weight*sum[k]/3;
        for(let j=0;j<3;j++)
          moment[k][j]+=weight*(sum[k]*sum[j]+a[k]*a[j]+b[k]*b[j]+c[k]*c[j])/12;
      }
      total+=weight;
    }
    if(total)for(let k=0;k<3;k++)for(let j=0;j<3;j++)moment[k][j]-=mean[k]*mean[j]/total;
    const trace=moment[0][0]+moment[1][1]+moment[2][2];
    const axis=principalAxis(moment,trace,.88);
    longAxes.set(part,axis);return axis;
  }
  return {visit,inside,boxes,panelNormal,longAxis};
}
function inspectionHit(o,d,a,b,c){
  const ab=inspectSub(b,a),ac=inspectSub(c,a),p=inspectCross(d,ac),det=dot3(ab,p);
  if(Math.abs(det)<=1e-12*Math.max(Number.MIN_VALUE,Math.hypot(...ab)*Math.hypot(...p)))return Infinity;
  const v=inspectSub(o,a),u=dot3(v,p)/det;
  if(u<0||u>1)return Infinity;
  const q=inspectCross(v,ab),w=dot3(d,q)/det;
  return w>=0&&u+w<=1?dot3(ac,q)/det:Infinity;
}
function inspectionClear(index,path,space){
  if(!path.eyes)return true; // Orthographic projection has no physical viewpoint.
  const radius=Math.max(space.scene.radius*.0003,Math.max(path.start.half,path.goal.half)*.001*Math.max(1,space.aspect));
  function clear(a,b,c,level){
    const midpoint=inspectionMix(a,c,.5),defect=Math.hypot(...inspectSub(b,midpoint))/2;
    if(defect>radius&&level<9){
      const ab=inspectionMix(a,b,.5),bc=inspectionMix(b,c,.5),m=inspectionMix(ab,bc,.5);
      return clear(a,ab,m,level+1)&&clear(m,bc,c,level+1);
    }
    const d=inspectSub(c,a),pad=radius+defect;
    return !index.visit(a,d,1,pad,space.first,space.end,(p,q,r)=>inspectionSweep(a,d,pad,p,q,r));
  }
  return clear(...path.eyes,0);
}
function inspectionScore(index,p,s,n,minVisibleArea=360,pattern=null){
  const range=4*s.scene.radius+Math.hypot(...inspectSub(p.center,s.scene.center));
  const lens=viewLens(p,s.aspect,s.projection,s.depthBox,range),box=projectBox(lens,s.box);
  if(!box)return 0;
  const [x0,y0,x1,y1]=box.map(x=>clamp(x,0,1)),w=x1-x0,h=y1-y0;
  if(w<=0||h<=0)return 0;
  const area=w*h*s.width*s.height;
  const crop=Math.min(1,w*h/Math.max(1e-12,(box[2]-box[0])*(box[3]-box[1])));
  let solo=0,shown=0;
  const count=pattern?pattern.length:n*n;
  for(let i=0;i<count;i++){
    const sampleX=pattern?pattern[i][0]:(i%n+.5)/n,sampleY=pattern?pattern[i][1]:(Math.floor(i/n)+.5)/n;
    const u=x0+w*sampleX,v=y0+h*sampleY,nx=2*u-1,ny=1-2*v;
    const {right,up,eye}=lens.axes,pers=lens.perspective;
    const span=pers?lens.near*lensTan:p.half;
    const o=p.center.map((z,k)=>z+(lens.distance-lens.near)*eye[k]+span*(nx*s.aspect*right[k]+ny*up[k]));
    const d=eye.map((z,k)=>-z+(pers?lensTan*(nx*s.aspect*right[k]+ny*up[k]):0));
    let target=Infinity,front=Infinity;
    index.visit(o,d,lens.far-lens.near,0,s.first,s.end,(a,b,c,part)=>{
      const t=inspectionHit(o,d,a,b,c);
      if(t>=0&&t<=lens.far-lens.near){
        if(part>=s.targetFirst&&part<s.targetEnd)target=Math.min(target,t);
        else front=Math.min(front,t);
      }
      return false;
    });
    if(!Number.isFinite(target))continue;
    solo++;
    if(target<front&&!s.masks.some(r=>u>=r[0]&&v>=r[1]&&u<=r[2]&&v<=r[3]))shown++;
  }
  return solo?crop*shown/solo*Math.min(1,area*shown/(count*minVisibleArea)):0;
}
function inspectionDuration(path,scene){
  const count=32,dt=1/count,diameter=2*scene.radius;
  let previous=null,lastSpeed=null,lastAccel=null,time=.48;
  for(let k=0;k<=count;k++){
    const p=inspectionPose(path,inspectionEase(k/count));
    if(!(p.half>1e-8)||Math.abs(p.pitch)>1.53)return Infinity;
    const eye=(path.eyes?inspectionEye(p):p.center).map(x=>x/diameter);
    if(previous){
      const speed=inspectSub(eye,previous.eye).map(x=>x/dt);
      const turn=Math.hypot(angleDelta(previous.p.yaw,p.yaw),p.pitch-previous.p.pitch)/dt;
      time=Math.max(time,Math.hypot(...speed)/.8,turn/(40*Math.PI/180),Math.abs(Math.log(p.half/previous.p.half))/dt/.9);
      if(lastSpeed){
        const accel=inspectSub(speed,lastSpeed).map(x=>x/dt);
        time=Math.max(time,Math.sqrt(Math.hypot(...accel)/1.6));
        if(lastAccel)time=Math.max(time,Math.cbrt(Math.hypot(...inspectSub(accel,lastAccel))/(8*dt)));
        lastAccel=accel;
      }
      lastSpeed=speed;
    }
    previous={eye,p};
  }
  return time;
}
// Keep the original line of sight and try progressively tighter framing. For a
// handle or fastener, the first useful view can still show the parent assembly.
function inspectionContextApproach(index,s,current){
  if(s.projection!=='perspective')return null;
  const eye=inspectionEye(s.start),center=s.box.center;
  const offset=inspectSub(eye,center),distance=Math.hypot(...offset);
  if(distance<=s.box.radius*1e-7)return null;
  const yaw=Math.atan2(offset[0],offset[2]),pitch=Math.atan2(offset[1],Math.hypot(offset[0],offset[2]));
  const fit=frameHalf(s.box,yaw,pitch,s.aspect,s.projection);
  const initialHalf=distance*lensTan;
  const required=Math.max(.64,current+.10);
  const minArea=Math.max(360,.005*s.width*s.height);
  for(const fraction of [0,.25,.5,.75]){
    const half=initialHalf*Math.pow(fit/initialHalf,fraction);
    const goal={center,yaw,pitch,half};
    const end=goal.center.map((v,i)=>v+offset[i]*(half/initialHalf));
    const path={start:s.start,goal,eyes:[eye,inspectionMix(eye,end,.5),end]};
    const duration=inspectionDuration(path,s.scene);
    if(duration>6||!inspectionClear(index,path,s))continue;
    // A denser confirmation guards thin features against a lucky coarse ray.
    const score=inspectionScore(index,goal,s,9,minArea);
    if(score>=required&&inspectionScore(index,goal,s,15,minArea)>=required)
      return {reason:'move',path,score,duration,approach:'context'};
  }
  return null;
}
// When a tight close-up and the old sightline both fail, look at a nearby
// small feature from the outward face of the previously selected flat part.
function inspectionPanelApproach(index,s,current){
  const part=s.previousPart;
  if(s.projection!=='perspective'||!Number.isInteger(part)||part<s.first||part>=s.end||
     s.targetEnd!==s.targetFirst+1||part===s.targetFirst)return null;
  const panel=index.boxes[part],feature=s.box;
  if(feature.radius>.35*panel.radius)return null;
  const gap=Math.hypot(...feature.center.map((x,i)=>Math.max(0,panel.lo[i]-x,x-panel.hi[i])));
  if(gap>2*feature.radius)return null;
  const normal=index.panelNormal(part);
  if(!normal)return null;
  const side=dot3(inspectSub(feature.center,panel.center),normal);
  if(Math.abs(side)<panel.radius*1e-4)return null;
  const outward=normal.map(x=>x*Math.sign(side));
  const a=inspectionEye(s.start),view=inspectSub(a,feature.center);
  const component=dot3(view,outward),tangent=view.map((x,i)=>x-component*outward[i]);
  const tangentLength=Math.hypot(...tangent);
  const needed=Math.max(.64,current+.10),minArea=Math.max(360,.005*s.width*s.height);
  // First try a grazing view on the exposed side, then a more frontal one.
  for(const angle of [Math.PI/3,Math.PI/6,0]){
    if(angle&&tangentLength<feature.radius*1e-6)continue;
    const axis=outward.map((x,i)=>x*Math.cos(angle)+(angle?tangent[i]/tangentLength*Math.sin(angle):0));
    const yaw=Math.atan2(axis[0],axis[2]),pitch=Math.atan2(axis[1],Math.hypot(axis[0],axis[2]));
    const fit=frameHalf(feature,yaw,pitch,s.aspect,s.projection);
    for(const scale of [4,2,1]){
      const goal={center:feature.center,yaw,pitch,half:fit*scale};
      const b=inspectionEye(goal),path={start:s.start,goal,eyes:[a,inspectionMix(a,b,.5),b]};
      const duration=inspectionDuration(path,s.scene);
      if(duration>6||!inspectionClear(index,path,s))continue;
      const score=inspectionScore(index,goal,s,9,minArea);
      if(score>=needed&&inspectionScore(index,goal,s,15,minArea)>=needed)
        return {reason:'move',approach:'panel',path,score,duration};
    }
  }
  return null;
}
// Low-discrepancy points avoid repeatedly landing in the same gaps in a fin stack.
function sideSamples(count,offset){
  function radicalInverse(value,base){
    let fraction=1/base,sum=0;
    while(value){sum+=(value%base)*fraction;value=Math.floor(value/base);fraction/=base}
    return sum;
  }
  return Array.from({length:count},(_,i)=>[radicalInverse(i+offset,2),radicalInverse(i+offset,3)]);
}
const sideScreen=sideSamples(137,1),sideConfirm=sideSamples(281,138);
function sideScore(index,p,s,pattern){
  return inspectionScore(index,p,s,0,Math.max(360,.005*s.width*s.height),pattern);
}
function inspectionSideView(index,s){
  const prev=s.previousPart,next=s.targetFirst;
  if(!s.repeatedSite||s.projection!=='perspective'||s.targetEnd!==next+1||
     !Number.isInteger(prev)||prev===next||prev<s.first||prev>=s.end)return null;
  const axis=index.longAxis(next);
  if(!axis)return null;
  const spacing=inspectSub(s.box.center,index.boxes[prev].center);
  const normal=inspectCross(axis,spacing),length=Math.hypot(...normal);
  if(length<=Math.max(s.box.radius*1e-6,.75*Math.hypot(...spacing)))return null;
  const previousAxis=index.longAxis(prev);
  if(!previousAxis||Math.abs(dot3(previousAxis,axis))<.95)return null;
  // Look perpendicular to both the length of the members and their repeat direction.
  const origin=inspectionEye(s.start),startScore=sideScore(index,s.start,s,sideConfirm);
  const required=Math.max(.35,startScore+.16);
  let best=null;
  const headings=[1,-1].map(sign=>{
    const d=normal.map(x=>sign*x/length);
    return {yaw:Math.atan2(d[0],d[2]),pitch:Math.atan2(d[1],Math.hypot(d[0],d[2])),scales:[1,1.5,2,2.5]};
  });
  // Keep the perpendicular views first. If both fail on an upright row,
  // compare the existing level view with three tightly framed oblique views.
  if(Math.abs(axis[1])>.95){
    headings.push({yaw:s.start.yaw,pitch:0,scales:[1.35]});
    for(const offset of [0,-.15,.15]){
      headings.push({yaw:s.start.yaw+offset,pitch:.15,scales:[1]});
    }
  }
  for(const [i,{yaw,pitch,scales}] of headings.entries()){
    if(i===2&&best)break;
    const fit=frameHalf(s.box,yaw,pitch,s.aspect,s.projection);
    for(const scale of scales){
      const goal={center:s.box.center,yaw,pitch,half:fit*scale};
      const end=inspectionEye(goal),path={start:s.start,goal,eyes:[origin,inspectionMix(origin,end,.5),end]};
      const duration=inspectionDuration(path,s.scene);
      if(duration>6||!inspectionClear(index,path,s))continue;
      const first=sideScore(index,goal,s,sideScreen);
      if(first<required)continue;
      const second=sideScore(index,goal,s,sideConfirm);
      if(second<required||Math.abs(first-second)>.10)continue;
      const score=Math.min(first,second),merit=score-.02*duration;
      if(!best||merit>best.merit)best={reason:'move',approach:'side',path,duration,score,merit};
    }
  }
  return best;
}
function planInspection(index,s){
  if(s.verifySide)return {reason:'sideArrival',score:sideScore(index,s.start,s,sideConfirm)};
  const current=inspectionScore(index,s.start,s,9);
  if(current>=.64)return {reason:'readable',score:current};
  if(s.verifyOnly)return {reason:'obscured',score:current};
  if(s.projection==='perspective'&&index.inside(inspectionEye(s.start),s.first,s.end))
    return {reason:'blocked',score:current};
  if(s.wantSide)return inspectionSideView(index,s)||{reason:'obscured',score:current};
  const {start,box,aspect,projection}=s,delta=inspectSub(box.center,start.center);
  const crossHeading=Math.atan2(delta[0],delta[2])+Math.PI/2;
  const angles=[[start.yaw,start.pitch],[start.yaw-.62,.35],[start.yaw+.62,.35],[start.yaw,.88],
    [start.yaw,-.36],[start.yaw-1.25,.54],[start.yaw+1.25,.54],[crossHeading,.26],[crossHeading+Math.PI,.26]];
  const options=angles.map(([yaw,pitch])=>{
    const goal={center:box.center,yaw,pitch,half:frameHalf(box,yaw,pitch,aspect,projection)};
    return {goal,score:inspectionScore(index,goal,s,5)};
  }).sort((a,b)=>b.score-a.score);
  let best=null,reason='obscured';
  for(const opt of options){
    if(opt.score<Math.max(.40,current+.05))continue;
    const goal=opt.goal,endScore=inspectionScore(index,goal,s,9);
    if(endScore<Math.max(.48,current+.07))continue;
    for(const lift of (projection==='perspective'?[0,.36]:[0])){
      const path={start,goal,eyes:null};
      if(projection==='perspective'){
        const a=inspectionEye(start),b=inspectionEye(goal),control=inspectionMix(a,b,.5);
        control[1]+=lift*Math.max(Math.hypot(...inspectSub(b,a)),box.radius);
        path.eyes=[a,control,b];
      }
      const duration=inspectionDuration(path,s.scene);
      if(duration>6){if(reason==='obscured')reason='slow';continue}
      if(!inspectionClear(index,path,s)){reason='blocked';continue}
      const late=inspectionScore(index,inspectionPose(path,.75),s,5);
      const merit=.82*endScore+.18*late-.027*duration;
      if(!best||merit>best.merit)best={reason:'move',path,duration,score:endScore,merit};
    }
  }
  const move=best||inspectionContextApproach(index,s,current)||inspectionPanelApproach(index,s,current);
  if(move)return move;
  return {reason,score:current,sideAvailable:!!inspectionSideView(index,s)};
}
let inspectionTree,inspectionVisibleParts=null;
self.onmessage=({data})=>{
  if(data.surface){inspectionTree=inspectionIndex(data.surface,data.offsets,data.boxes);return}
  const {id,space}=data;
  lensTan=Number.isFinite(space.lensTan)&&space.lensTan>=.12&&space.lensTan<=.6?space.lensTan:defaultLensTan;
  inspectionVisibleParts=Array.isArray(space.visibleParts)?new Set(space.visibleParts):null;
  self.postMessage({id,...planInspection(inspectionTree,space)});
};
