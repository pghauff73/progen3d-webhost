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

// Eye knots and points of interest are in native Y-up metres. Curves are sampled once.
// Playback uses the checked polyline with shared position/angle travel times.
function buildWalkRoute(profile){
  const mix=(a,b,u)=>a.map((x,i)=>x+(b[i]-x)*u);
  const dist=(a,b)=>Math.hypot(...a.map((x,i)=>b[i]-x));
  const extend=(a,b)=>a.map((x,i)=>2*x-b[i]);
  const lerpAt=(a,b,t,ta,tb)=>mix(a,b,(t-ta)/(tb-ta));
  function segment(p0,p1,p2,p3,u){
    const t1=Math.sqrt(dist(p0,p1)),t2=t1+Math.sqrt(dist(p1,p2)),t3=t2+Math.sqrt(dist(p2,p3));
    const t=t1+(t2-t1)*u;
    const a=lerpAt(p0,p1,t,0,t1),b=lerpAt(p1,p2,t,t1,t2),c=lerpAt(p2,p3,t,t2,t3);
    return lerpAt(lerpAt(a,b,t,0,t2),lerpAt(b,c,t,t1,t3),t,t1,t2);
  }
  const radians=profile.maxTurnDegPerSecond*Math.PI/180;
  return profile.chapters.map(chapter=>{
    const eyes=chapter.keys.map(k=>k[0]);
    const angles=chapter.keys.map(([e,a])=>[Math.atan2(e[0]-a[0],e[2]-a[2]),Math.atan2(e[1]-a[1],Math.hypot(e[0]-a[0],e[2]-a[2]))]);
    for(let i=1;i<angles.length;i++)angles[i][0]=angles[i-1][0]+angleDelta(angles[i-1][0],angles[i][0]);
    const samples=[{eye:eyes[0],yaw:angles[0][0],pitch:angles[0][1],time:0}];
    for(let i=0;i<eyes.length-1;i++){
      const a=eyes[i],b=eyes[i+1],n=Math.max(12,Math.ceil(dist(a,b)/.035));
      const prev=eyes[i-1]||extend(a,b),next=eyes[i+2]||extend(b,a);
      for(let j=1;j<=n;j++){
        const u=j/n,eye=segment(prev,a,b,next,u),smooth=u*u*(3-2*u);
        const [yaw,pitch]=mix(angles[i],angles[i+1],smooth),last=samples.at(-1);
        const seconds=Math.max(dist(last.eye,eye)/chapter.speed,Math.hypot(yaw-last.yaw,pitch-last.pitch)/radians);
        samples.push({eye,yaw,pitch,time:last.time+seconds});
      }
    }
    // Trapezoidal speed envelope. At cruise its derivative is one.
    const travel=samples.at(-1).time,ramp=Math.min(.65,travel/2);
    return {...chapter,turnRate:radians,samples,travel,ramp,duration:travel+ramp};
  });
}
function sampleWalk(chapter,seconds){
  if(chapter.samples.length===1)return chapter.samples[0];
  const t=clamp(seconds,0,chapter.duration),r=chapter.ramp,remaining=chapter.duration-t;
  const s=t<r?t*t/(2*r):remaining<r?chapter.travel-remaining*remaining/(2*r):t-r/2;
  const pts=chapter.samples;
  let a=0,b=pts.length-1;
  while(b-a>1){const m=(a+b)>>1;if(pts[m].time<=s)a=m;else b=m}
  const p=pts[a],q=pts[b],u=clamp((s-p.time)/(q.time-p.time),0,1);
  return {eye:p.eye.map((x,i)=>x+u*(q.eye[i]-x)),yaw:p.yaw+u*(q.yaw-p.yaw),pitch:p.pitch+u*(q.pitch-p.pitch)};
}
function walkLens(pose,aspect,far){
  const axes=basis(pose.yaw,pose.pitch);
  const tan=Math.min(Math.tan(43*Math.PI/180),Math.max(Math.tan(30*Math.PI/180),.46/aspect));
  return {axes,center:pose.eye.map((x,i)=>x-axes.eye[i]),distance:1,half:tan,tan,near:.055,far:Math.max(30,far),aspect,perspective:true};
}
// Bind tour subjects once per verified build. An ambiguous declaration has no edit action.
function walkLandmarkRanges(text,items){
  const emitted=new Set(items.map(part=>part.rule)),ranges=new Map();
  for(const {name,start} of walkDeclarations(text)){
    if(emitted.has(name))ranges.set(name,ranges.has(name)?null:[start,start+name.length]);
  }
  return ranges;
}
function makeWalkControls(viewport,leaveMotion,editLandmark,onEvent=()=>{}){
  const bar=$('walkBar'),launch=$('walkStart'),play=$('walkPlay'),select=$('walkChapter'),seek=$('walkSeek');
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  let route=null,opened=false,playing=false,chapter=0,seconds=0,ticket=0;
  const sourceButton=$('walkSource'),inspection=$('walkInspection');
  let worker=null,notice='';
  const firstPlayable=()=>route?.findIndex(ch=>ch.samples.length>0)??-1;
  function report(){
    const ch=route?.[chapter],map=$('walkMap'),key=$('walkMapKey');
    inspection.hidden=!ch?.change;
    if(inspection.hidden)return;
    const label={kept:'Original path and view retained',rerouted:'Path replanned',reframed:'Camera aim adjusted',hold:'Stopped before obstruction',derived:'Path derived from room geometry'};
    const reason=ch.reason?' · '+ch.reason:'';
    $('walkReport').textContent=ch.name+' — '+label[ch.change]+reason+(ch.shift?' · peak path change '+ch.shift.toFixed(2)+' m':'');
    map.hidden=key.hidden=!(ch.before?.length||ch.after?.length);
    if(map.hidden||!inspection.open)return;
    const context=map.getContext('2d'),series=[ch.before||[],ch.after||[]];
    const point=(p,yaw)=>[p[0]-1.4*Math.sin(yaw),p[1],p[2]-1.4*Math.cos(yaw)];
    const gaze=ch.eyeAim?[ch.eyeAim.old,ch.eyeAim.new].map(angles=>[ch.eyeAim.eye,point(ch.eyeAim.eye,angles[0])]):[];
    const all=[...series.flat(),...gaze.flat()],xs=all.map(p=>p[0]),zs=all.map(p=>p[2]);
    const x=Math.min(...xs),z=Math.min(...zs),w=Math.max(...xs)-x,h=Math.max(...zs)-z;
    const scale=Math.min((map.width-24)/Math.max(.1,w),(map.height-24)/Math.max(.1,h));
    context.clearRect(0,0,map.width,map.height);
    function line(points,color,dash,width){
      if(!points.length)return;
      context.lineWidth=width;context.strokeStyle=color;context.setLineDash(dash);context.beginPath();
      points.forEach((p,i)=>context[i?'lineTo':'moveTo']((map.width-w*scale)/2+(p[0]-x)*scale,(map.height-h*scale)/2+(p[2]-z)*scale));context.stroke();
    }
    line(series[0],'#f5cf92',[6,4],4);line(series[1],'#86e0b4',[],2);
    if(gaze.length){line(gaze[0],'#f5cf92',[4,3],3);line(gaze[1],'#86e0b4',[],3)}
    key.textContent=ch.change==='derived'?'Green · generated route':'Dashed amber · original    Green · current'+(gaze.length?'    Short lines · view direction':'');
  }
  inspection.ontoggle=report;
  let ranges=new Map(),lookYaw=0,lookPitch=0;
  const active=()=>route[chapter];
  function refresh(){
    bar.hidden=!route&&!notice;
    $('walkStatus').textContent=notice;$('walkStatus').hidden=!notice;launch.hidden=!!notice;
    launch.textContent=opened?'Exit tour':'Walk through';
    launch.setAttribute('aria-expanded',String(opened));
    $('walkTransport').hidden=!opened;
    if(!opened)return;
    const landmark=active().landmark;
    sourceButton.hidden=!ranges.get(landmark);
    sourceButton.setAttribute('aria-label','Edit landmark '+landmark);
    select.value=String(chapter);seek.max=String(active().duration);seek.value=String(seconds);
    seek.setAttribute('aria-valuetext',Math.round(seconds)+' of '+Math.round(active().duration)+' seconds');
    play.textContent=playing?'Pause':active().blocked&&seconds>=active().duration?'Replay chapter':chapter===route.length-1&&seconds>=active().duration?'Replay':'Play';
    play.setAttribute('aria-pressed',String(playing));
  }
  function pause(reason='pause'){if(playing){playing=false;onEvent(typeof reason==='string'?reason:'pause');refresh()}}
  function close(){
    if(!opened)return;
    onEvent('close');opened=false;playing=false;delete document.body.dataset.walking;
    viewport.walkSession(null);refresh();
  }
  function change(index,t=0){if(!route?.[index]?.samples.length)return;if(chapter!==index)onEvent('chapter');chapter=index;seconds=t;lookYaw=lookPitch=0;report();refresh();viewport.redraw()}
  function tick(dt){
    if(!playing)return;
    // Rejoin the authored gaze at the route's turn limit after a touch inspection.
    const offset=Math.hypot(lookYaw,lookPitch);
    if(offset>.00001){
      const fraction=Math.max(0,1-active().turnRate*dt/offset);
      lookYaw*=fraction;lookPitch*=fraction;
      return;
    }
    const next=seconds+dt;
    if(next>=active().duration){
      if(active().blocked||chapter+1===route.length||!route[chapter+1].samples.length){seconds=active().duration;pause(active().blocked?'blocked':'complete');refresh()}
      else change(chapter+1,Math.min(next-active().duration,route[chapter+1].duration));
    }else{seconds=next;seek.value=String(seconds);if(Math.floor(next-dt)!==Math.floor(next))refresh()}
  }
  const session={close,pause,tick,playing:()=>playing,time:()=>seconds,pose(){
    const p=sampleWalk(active(),seconds);
    return {...p,yaw:p.yaw+lookYaw,pitch:clamp(p.pitch+lookPitch,-1.35,1.35)};
  },look(dx,dy){pause();lookYaw=angleDelta(0,lookYaw-dx*.005);lookPitch=clamp(lookPitch+dy*.005,-1.25,1.25);viewport.redraw()}};
  launch.onclick=()=>{
    if(opened){close();return}
    if(firstPlayable()<0||!viewport.hasGraphics())return;
    leaveMotion();opened=true;playing=!reduced.matches;onEvent('open');if(playing)onEvent('play');document.body.dataset.walking='true';
    chapter=firstPlayable();viewport.walkSession(session);change(chapter);
  };
  sourceButton.onclick=()=>{
    if(!opened)return;
    const range=ranges.get(active().landmark);
    if(range){close();editLandmark(range)}
  };
  play.onclick=()=>{
    if(playing){pause();return}
    if(seconds>=active().duration){if(active().blocked)change(chapter);else if(chapter===route.length-1)change(firstPlayable());else if(!route[chapter+1].samples.length)change(chapter)}
    playing=true;onEvent('play');refresh();viewport.redraw();
  };
  select.onchange=()=>{const next=Number(select.value);pause();change(next)};
  seek.oninput=()=>{const next=Number(seek.value);pause();onEvent('scrub');change(chapter,next)};
  reduced.addEventListener('change',()=>{if(reduced.matches)pause()});
  document.addEventListener('visibilitychange',()=>{if(document.hidden)pause()});
  $('galleryButton').addEventListener('click',pause);
  const cache=new Map();
  function clear(){
    ticket++;if(worker){worker.terminate();worker=null}
    close();route=null;notice='';chapter=0;inspection.open=false;inspection.hidden=true;refresh();
  }
  function install(text,items,tracks){
    notice='';
    if(!tracks.length){onEvent('unavailable');notice='No connected walkthrough found on the supported floor.';refresh();return}
    onEvent('ready');ranges=walkLandmarkRanges(text,items);route=tracks;chapter=Math.max(0,firstPlayable());
    select.replaceChildren(...route.map((ch,i)=>{
      const option=new Option(ch.name+(ch.blocked?' · stopped':''),String(i));
      option.disabled=!ch.samples.length;return option;
    }));
    launch.disabled=firstPlayable()<0||!viewport.hasGraphics();report();refresh();
  }
  async function match(text,entry,items){
    clear();
    const id=ticket,owners=new Set(items.map(p=>p.rule));
    if(entry&&!isWalkResidence(owners))entry=null;
    if(!entry){
      const roles=walkRoles(text),live=[...owners].map(name=>({name,...roles.get(name)}));
      if(!live.some(walkSupport)||new Set(live.filter(walkSubject).map(o=>o.zone||o.name)).size<2)return;
    }
    onEvent('prepare');let profile=null,reference=null;
    function fail(){if(id===ticket){clear();onEvent('failed');fileNotice('The walkthrough could not be inspected.')}}
    try{
      if(entry){
        const [canonical,spec]=await Promise.all([assetText(entry.path),assetText(entry.walkthrough)]);
        if(id!==ticket)return;
        profile=JSON.parse(spec);
        if(text===canonical){
          if(!cache.has(entry.walkthrough))cache.set(entry.walkthrough,buildWalkRoute(profile));
          install(text,items,cache.get(entry.walkthrough));return;
        }
        reference=JSON.parse(await assetText(profile.geometryReference));
        if(id!==ticket)return;
      }
      notice='Inspecting walkthrough…';refresh();
      const stream=new Float32Array(items[0].mesh.buffer).slice();
      const parts=items.map(p=>({start:p.mesh.byteOffset/32,count:p.mesh.length/8,name:p.rule,alpha:p.alpha}));
      const task=new Worker('modules/walk-plan-worker.js');worker=task;
      task.onmessage=({data})=>{
        task.terminate();if(id!==ticket)return;worker=null;
        if(data.error){fail();return}
        install(text,items,data.route);
      };
      task.onerror=fail;
      task.postMessage({text,stream,parts,profile,reference},[stream.buffer]);
    }catch{fail()}
  }
  return {clear,match,pause,close,isOpen:()=>opened,state:()=>({opened,playing,chapter,seconds,
    decisions:route?.map(ch=>({name:ch.name,outcome:ch.change,reason:ch.reason,shift:ch.shift}))})};
}

// Names and editor ranges come from declarations. Bounds and obstacles come from emitted meshes.
function* walkDeclarations(source){
  const clean=source.replace(/#[^\r\n]*|\/\/[^\r\n]*/g,comment=>' '.repeat(comment.length));
  for(const block of clean.matchAll(/\bObject\s*\(\s*((?:[A-Za-z_]\w*\s*\([^()]*\)\s*)+)\)/g)){
    const fields=Object.fromEntries([...block[1].matchAll(/([A-Za-z_]\w*)\s*\(([^()]*)\)/g)].map(m=>[m[1],m[2].trim()]));
    const id=/\bid\s*\(\s*([A-Za-z_]\w*)\s*\)/.exec(block[1]);
    if(!id)continue;
    const start=block.index+block[0].indexOf(block[1])+id.index+id[0].lastIndexOf(id[1]);
    yield {name:id[1],start,fields};
  }
}
function walkRoles(source){
  const roles=new Map();
  for(const {name,fields} of walkDeclarations(source)){
    if(!fields.class)continue;
    const terms=(fields.taxonomy||'').split(/\s+/);
    roles.set(name,{kind:fields.class,zone:terms.length>=3?terms[terms.length-2]:''});
  }
  return roles;
}
const walkDistance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
const walkSupport=o=>/slab|floor|stair|pavement|terrain|deck|landing|ramp/i.test(o.kind)&&!/roof/i.test(o.zone+' '+o.name);
const walkSubject=o=>/furniture|appliance|sanitary|workstation|fixture|cabinet|machine|sofa|chair|table|bed|equipment/i.test(o.kind)&&!walkSupport(o);

function isWalkResidence(owners){
  return ['WestWraparoundFins','GalleryFlight','GroundRaft','GuestHallWall'].filter(id=>owners.has(id)).length>=3;
}

async function inspectWalkScene(packet){
  const {stream,parts,roles}=packet,objects=new Map(),offsets=[],boxes=[];
  for(const [i,p] of parts.entries()){
    offsets.push(p.start);
    const lo=[Infinity,Infinity,Infinity],hi=lo.map(()=>-Infinity);
    for(let v=p.start*8;v<(p.start+p.count)*8;v+=8)for(let k=0;k<3;k++){
      const value=stream[v+k];lo[k]=Math.min(lo[k],value);hi[k]=Math.max(hi[k],value);
    }
    boxes.push(makeBounds(lo,hi));
    if(!objects.has(p.name))objects.set(p.name,{name:p.name,...roles.get(p.name),parts:[],count:0});
    const owner=objects.get(p.name);owner.parts.push(i);owner.count+=p.count;
  }
  offsets.push(stream.length/8);
  for(const o of objects.values()){
    const bs=o.parts.map(i=>boxes[i]);Object.assign(o,rangeBounds(bs,0,bs.length));
    const values=new Float32Array(o.count*3+o.parts.length*2);
    let n=0;
    for(const i of o.parts){
      const p=parts[i];values[n++]=p.alpha;values[n++]=p.count;
      for(let v=p.start*8;v<(p.start+p.count)*8;v+=8)for(let k=0;k<3;k++)values[n++]=stream[v+k];
    }
    const hash=await crypto.subtle.digest('SHA-256',values);
    o.hash=Array.from(new Uint8Array(hash),v=>v.toString(16).padStart(2,'0')).join('');
  }
  const index=inspectionIndex(stream,offsets,boxes,8);
  const down=[0,-1,0];
  function support(eye,tolerance=.36){
    const o=[eye[0],eye[1]-1.60+tolerance,eye[2]];
    let best=Infinity;
    index.visit(o,down,2*tolerance,0,0,parts.length,(a,b,c,i)=>{
      if(!walkSupport(objects.get(parts[i].name)))return false;
      const n=inspectCross(inspectSub(b,a),inspectSub(c,a));
      if(Math.abs(n[1])<.7*Math.hypot(...n))return false;
      const t=inspectionHit(o,down,a,b,c);
      if(t>=0&&t<=2*tolerance)best=Math.min(best,t);
      return false;
    });
    return Number.isFinite(best)?o[1]-best:null;
  }
  // Axis-aligned swept volume from shin to above eye level, with a 0.22 m lateral margin.
  // A 32 cm lower gap accommodates individual stair treads and low floor finishes.
  function blocker(a,b,only=null){
    const mid=[a[0],a[1]-.53,a[2]],d=inspectSub(b,a),pad=[.22,.75,.22];
    let hit='';
    index.visit(mid,d,1,pad,0,parts.length,(u,v,w,i)=>{
      const name=parts[i].name;
      if(only&&!only.has(name))return false;
      if(!inspectionSweep(mid,d,pad,u,v,w))return false;
      hit=name;return true;
    });
    return hit;
  }
  function inside(p,names=null){
    for(let i=0;i<parts.length;i++){
      if(names&&!names.has(parts[i].name))continue;
      const box=boxes[i];
      for(const y of [p[1],p[1]-.56,p[1]-1.12]){
        if(y<=box.lo[1]||y>=box.hi[1]||p[0]<=box.lo[0]||p[0]>=box.hi[0]||p[2]<=box.lo[2]||p[2]>=box.hi[2])continue;
        if(index.inside([p[0],y,p[2]],i,i+1))return parts[i].name;
      }
    }
    return '';
  }
  function supported(a,b){
    const steps=Math.max(1,Math.ceil(walkDistance(a,b)/.12));
    let previous=null;
    for(let j=0;j<=steps;j++){
      const h=support(inspectionMix(a,b,j/steps));
      if(h===null||(previous!==null&&Math.abs(h-previous)>.24))return false;
      previous=h;
    }
    return true;
  }
  function free(a,b){return !blocker(a,b)&&supported(a,b)}
  function targetPoints(owner){
    if(owner.points)return owner.points;
    const pts=[],total=owner.count/3,step=Math.max(1,Math.floor(total/70));let ordinal=0;
    for(const i of owner.parts){const p=parts[i];
      for(let k=p.start;k<p.start+p.count;k+=3){
        if(ordinal++%step!==0)continue;
        pts.push([0,1,2].map(j=>(stream[k*8+j]+stream[(k+1)*8+j]+stream[(k+2)*8+j])/3));
      }
    }
    owner.points=pts;return pts;
  }
  function sight(eye,p,name){
    const d=inspectSub(p,eye);let blocking='';
    index.visit(eye,d,1,0,0,parts.length,(a,b,c,i)=>{
      if(parts[i].name===name||parts[i].alpha<.3)return false;
      const t=inspectionHit(eye,d,a,b,c);
      if(t>1e-5&&t<.99999){blocking=parts[i].name;return true}
      return false;
    });
    return blocking;
  }
  function view(eye,owner,pose=null){
    const pts=targetPoints(owner),lenses=pose?[walkLens(pose,.54,200),walkLens(pose,2.16,200)]:[];
    let first=null,count=0,blocked='';
    for(const point of pts){
      if(lenses.some(lens=>{const xy=projectPoint(lens,point);return !xy||xy.some(v=>v<.08||v>.92)}))continue;
      const h=sight(eye,point,owner.name);
      if(h){blocked=h;continue}
      if(!first||walkDistance(point,owner.center)<walkDistance(first,owner.center))first=point;
      count++;
    }
    return {point:first,count,blocked};
  }
  return {objects,parts,boxes,support,blocker,inside,supported,free,view};
}

// Grid states include elevation. A stair can join levels; a line of sight over a void cannot.
function findWalkPath(scene,start,end,limit=4500){
  if(!scene.free(start,start)||!scene.free(end,end)||scene.inside(start)||scene.inside(end))return null;
  if(scene.free(start,end))return [start,end];
  const cell=.30,heap=[],seen=new Map();
  function push(n){
    let i=heap.length;heap.push(n);
    while(i){const p=(i-1)>>1;if(heap[p].f<=n.f)break;heap[i]=heap[p];i=p}heap[i]=n;
  }
  function pop(){
    const best=heap[0],last=heap.pop();
    if(heap.length){let i=0;while(2*i+1<heap.length){
      let c=2*i+1;if(c+1<heap.length&&heap[c+1].f<heap[c].f)c++;
      if(heap[c].f>=last.f)break;heap[i]=heap[c];i=c;
    }heap[i]=last}return best;
  }
  const key=(x,z,y)=>x+','+z+','+Math.round(y*12);
  push({x:0,z:0,p:start,g:0,f:walkDistance(start,end),prev:null});seen.set(key(0,0,start[1]),0);
  const moves=[[-1,0],[1,0],[0,-1],[0,1],[-1,1],[1,1],[-1,-1],[1,-1]];
  for(let visited=0;heap.length&&visited<limit;){
    const n=pop();if(n.g>seen.get(key(n.x,n.z,n.p[1])))continue;visited++;
    if(walkDistance(n.p,end)<1.5&&scene.free(n.p,end)){
      const chain=[end];for(let t=n;t;t=t.prev)chain.push(t.p);chain.reverse();
      // Retain endpoints of elevation changes unless the swept shortcut has continuous support.
      const simple=[chain[0]];let a=0;
      while(a<chain.length-1){
        let b=chain.length-1;while(b>a+1&&!scene.free(chain[a],chain[b]))b--;
        simple.push(chain[b]);a=b;
      }
      return simple;
    }
    for(const [dx,dz] of moves){
      const x=n.x+dx,z=n.z+dz,p=[start[0]+cell*x,n.p[1],start[2]+cell*z];
      const floor=scene.support(p,.24);if(floor===null)continue;p[1]=floor+1.60;
      const k=key(x,z,p[1]),g=n.g+walkDistance(n.p,p);
      if(g>=(seen.get(k)??Infinity)||!scene.free(n.p,p))continue;
      seen.set(k,g);push({x,z,p,g,f:g+walkDistance(p,end),prev:n});
    }
  }
  return null;
}
function walkAim(p,target){
  const v=inspectSub(p,target);
  return {yaw:Math.atan2(v[0],v[2]),pitch:Math.atan2(v[1],Math.hypot(v[0],v[2]))};
}
function timedWalk(ch,points){
  const samples=[];let t=0;
  for(const p of points){
    const last=samples.at(-1),q={...p};
    if(last){
      q.yaw=last.yaw+angleDelta(last.yaw,q.yaw);
      const dt=Math.max(walkDistance(last.eye,q.eye)/ch.speed,Math.hypot(q.yaw-last.yaw,q.pitch-last.pitch)/ch.turnRate);
      if(dt<1e-7)continue;t+=dt;
    }
    samples.push({...q,time:t});
  }
  const ramp=Math.min(.65,t/2);
  return {...ch,samples,travel:t,ramp,duration:t+ramp};
}
function softenWalk(scene,path){
  const out=[path[0]];
  for(let i=1;i<path.length-1;i++){
    const prev=path[i-1],p=path[i],next=path[i+1];
    const a=inspectionMix(p,prev,Math.min(.30,.45/walkDistance(p,prev)));
    const b=inspectionMix(p,next,Math.min(.30,.45/walkDistance(p,next)));
    const curve=[a];
    for(let j=1;j<=8;j++){const u=j/8;curve.push(inspectionMix(inspectionMix(a,p,u),inspectionMix(p,b,u),u))}
    if(curve.slice(1).every((v,j)=>scene.free(curve[j],v)))out.push(...curve);else out.push(p);
  }
  out.push(path.at(-1));return out;
}
function nearWalkView(scene,origin,owner=null,radius=1.5){
  for(let r=0;r<=radius+.001;r+=.30)for(let k=0;k<(r?16:1);k++){
    const a=k*Math.PI/8,p=[origin[0]+r*Math.cos(a),origin[1],origin[2]+r*Math.sin(a)];
    if(scene.support(p)===null||scene.blocker(p,p)||scene.inside(p))continue;
    if(!owner||scene.view(p,owner).count>=2)return p;
  }
  return null;
}

function walkSnapshot(scene){
  return Object.fromEntries([...scene.objects].map(([id,o])=>[id,{hash:o.hash,kind:o.kind,zone:o.zone,lo:o.lo,hi:o.hi}]));
}
function walkTrace(samples){
  return samples.filter((p,i)=>i===0||i===samples.length-1||i%Math.max(1,Math.floor(samples.length/80))===0).map(p=>p.eye);
}
function adaptHouseWalk(scene,profile,reference){
  const route=buildWalkRoute(profile),changed=new Set(),floors=[];
  for(const [id,o] of scene.objects){
    const old=Object.hasOwn(reference,id)?reference[id]:null;
    if(!old||old.hash!==o.hash||old.kind!==o.kind||old.zone!==o.zone)changed.add(id);
  }
  for(const [id,old] of Object.entries(reference)){
    if(!scene.objects.has(id))changed.add(id);
    if(changed.has(id)&&walkSupport({...old,name:id}))floors.push(old);
  }
  for(const id of changed){const o=scene.objects.get(id);if(o&&walkSupport(o))floors.push(o)}
  const live=[...changed].filter(k=>scene.objects.has(k));
  function affected(a,b,boxes,pad){
    return boxes.some(o=>[0,1,2].every(k=>Math.min(a[k],b[k])<=o.hi[k]+pad[k]&&Math.max(a[k],b[k])>=o.lo[k]-pad[k]));
  }
  const candidates=live.map(id=>scene.objects.get(id));
  function fault(a,b){
    if(affected(a,b,candidates,[.24,1.40,.24])){
      const h=scene.blocker(a,b,changed);if(h)return h;
    }
    if(floors.length&&affected(a,b,floors,[.3,2.0,.3])&&!scene.supported(a,b))return 'missing floor';
    return '';
  }
  const seam=new Map();
  for(let i=1;i<route.length;i++){
    if(!route[i].continuous)continue;
    const p=route[i].samples[0].eye;
    if(fault(p,p)||scene.inside(p,changed))seam.set(i,nearWalkView(scene,p));
  }
  function hold(ch,samples,reason,base){
    const kept=samples.slice();
    const stopped=kept.length?timedWalk(ch,kept):{...ch,samples:[],duration:0};
    return {...stopped,change:'hold',reason,blocked:true,before:base,after:walkTrace(kept)};
  }
  return route.map((ch,ci)=>{
    if(!changed.size)return {...ch,change:'kept'};
    const pts=ch.samples,base=walkTrace(pts),owner=scene.objects.get(ch.landmark);
    if(!owner)return hold(ch,[],'Landmark removed: '+ch.landmark,base);
    let start=pts[0].eye,end=pts.at(-1).eye,reason='',adjusted=null,shift=0;
    const bad=[];
    for(let i=0;i<pts.length;i++){
      const hit=fault(pts[Math.max(0,i-1)].eye,pts[i].eye);
      if(hit){bad.push(i);if(!reason)reason=hit}
    }
    if(scene.inside(start,changed)){bad.unshift(0);reason=reason||'obstructed start'}
    if(seam.has(ci)){start=seam.get(ci);if(!bad.includes(0))bad.unshift(0)}
    if(seam.has(ci+1)){end=seam.get(ci+1);if(!bad.includes(pts.length-1))bad.push(pts.length-1)}
    if(bad.length){
      let l=Math.max(0,bad[0]-5),r=Math.min(pts.length-1,bad.at(-1)+5);
      while(l>0&&!scene.free(pts[l].eye,pts[l].eye))l--;
      while(r<pts.length-1&&!scene.free(pts[r].eye,pts[r].eye))r++;
      const first=l===0?start:pts[l].eye,last=r===pts.length-1?end:pts[r].eye;
      const a=first&&nearWalkView(scene,first),b=last&&nearWalkView(scene,last);
      const path=a&&b&&findWalkPath(scene,a,b);
      if(!path){
        // Playback stops before the first invalid segment. An unsafe starting pose is never advertised.
        const count=bad[0];return hold(ch,pts.slice(0,count),reason||'No supported passage',base);
      }
      const soft=softenWalk(scene,path);
      const via=[soft[0]];
      for(let j=1;j<soft.length;j++){
        const n=Math.max(1,Math.ceil(walkDistance(soft[j-1],soft[j])/.075));
        for(let k=1;k<=n;k++)via.push(inspectionMix(soft[j-1],soft[j],k/n));
      }
      let length=0;const s=via.map((p,i)=>i?(length+=walkDistance(p,via[i-1])):0);
      const remap=via.map((eye,i)=>{
        const scaled=(length?s[i]/length:0)*(r-l),j=Math.min(r,l+Math.floor(scaled)),next=pts[Math.min(j+1,r)],u=scaled%1;
        const orig=inspectionMix(pts[j].eye,next.eye,u);shift=Math.max(shift,walkDistance(eye,orig));
        return {eye,yaw:pts[j].yaw+u*angleDelta(pts[j].yaw,next.yaw),pitch:pts[j].pitch+u*(next.pitch-pts[j].pitch)};
      });
      const all=[...pts.slice(0,l),...remap,...pts.slice(r+1)];
      // Certify both splice joins as well as the smoothed replacement.
      const joins=[[pts[l-1]?.eye,remap[0].eye],[remap.at(-1).eye,pts[r+1]?.eye]];
      if(joins.some(([x,y])=>x&&y&&!scene.free(x,y)))return hold(ch,pts.slice(0,bad[0]),reason||'No clear join',base);
      adjusted=timedWalk(ch,all);
    }
    let result=adjusted||ch;
    const prior=reference[ch.landmark];
    const oldCenter=prior?.lo.map((v,k)=>(v+prior.hi[k])/2)||owner.center;
    const delta=inspectSub(owner.center,oldCenter),moved=Math.hypot(...delta)>.04;
    const viewChanged=changed.has(ch.landmark)||adjusted||pts.some((p,i)=>i%16===0&&affected(p.eye,owner.center,candidates,owner.half));
    if(!viewChanged)return {...ch,change:'kept'};
    // Inspect actual triangular surface points at representative views in both screen orientations.
    const anchors=[.08,.25,.49,.71,.91,.98];
    const probes=anchors.map(f=>{
      const ix=Math.min(result.samples.length-1,Math.round(f*(result.samples.length-1))),p=result.samples[ix];
      return {ix,p,visible:scene.view(p.eye,owner,p)};
    });
    const framed=probes.find(q=>q.visible.count>=2);
    let eyeAim=null;
    if(moved||!framed){
      const choices=probes.map(q=>({...q,any:scene.view(q.p.eye,owner)})).filter(q=>q.any.count>=2);
      choices.sort((a,b)=>b.any.count-a.any.count);
      const q=choices[0];
      if(q){
        const goal=walkAim(q.p.eye,q.any.point),yaw=angleDelta(q.p.yaw,goal.yaw),pitch=goal.pitch-q.p.pitch;
        if(Math.abs(yaw)+Math.abs(pitch)>.025||!framed){
          const len=result.samples.length-1,idx=q.ix;
          result=timedWalk(ch,result.samples.map((p,i)=>{
            const rel=i<=idx?i/Math.max(1,idx):(len-i)/Math.max(1,len-idx);
            const w=rel*rel*(3-2*rel);
            return {...p,yaw:p.yaw+yaw*w,pitch:p.pitch+pitch*w};
          }));
          eyeAim={eye:q.p.eye,old:[q.p.yaw,q.p.pitch],new:[goal.yaw,goal.pitch]};
        }
      }else{
        // Seek a nearby position with a clear view, then return to the same route join.
        const k=Math.floor(result.samples.length*.55),p=result.samples[k];
        const eye=nearWalkView(scene,p.eye,owner,2.1),path=eye&&findWalkPath(scene,p.eye,eye,1800);
        if(!path)return hold(ch,result.samples.slice(0,k+1),'View of '+ch.landmark+' blocked by '+(probes.find(q=>q.visible.blocked)?.visible.blocked||'enclosing geometry'),base);
        const pts2=softenWalk(scene,path),goal=walkAim(eye,scene.view(eye,owner).point);
        const detour=pts2.map((eye,i)=>({eye,yaw:p.yaw+angleDelta(p.yaw,goal.yaw)*i/(pts2.length-1||1),pitch:p.pitch+(goal.pitch-p.pitch)*i/(pts2.length-1||1)}));
        result=timedWalk(ch,[...result.samples.slice(0,k),...detour,...detour.slice(0,-1).reverse(),...result.samples.slice(k+1)]);
        adjusted=result;reason=ch.landmark+' sightline';shift=Math.max(shift,walkDistance(eye,p.eye));
      }
    }
    if(!adjusted&&!eyeAim)return {...ch,change:'kept'};
    return {...result,change:adjusted?'rerouted':'reframed',reason:reason||ch.landmark,shift,before:base,after:walkTrace(result.samples),eyeAim};
  });
}
// For static unprofiled buildings, pick visible stops around distinct semantic room groups.
function discoverWalk(scene){
  const byZone=new Map();
  for(const o of scene.objects.values()){
    if(!walkSubject(o)||o.hi[1]-o.lo[1]<.32||o.radius<.36)continue;
    const zone=o.zone||o.name,arr=byZone.get(zone)||[];arr.push(o);byZone.set(zone,arr);
  }
  if(byZone.size<2)return [];
  const stops=[];
  for(const [zone,objects] of byZone){
    let best=null;
    for(const owner of objects.sort((a,b)=>b.radius-a.radius).slice(0,3)){
      const d=clamp(owner.radius*1.85,1.25,3.25);
      for(let i=0;i<12;i++){
        const angle=i*Math.PI/6,p=[owner.center[0]+d*Math.sin(angle),owner.lo[1]+1.60,owner.center[2]+d*Math.cos(angle)];
        const h=scene.support(p,.5);if(h===null)continue;p[1]=h+1.60;
        if(scene.blocker(p,p)||scene.inside(p))continue;
        const aim=walkAim(p,owner.center),score=scene.view(p,owner,{eye:p,...aim});
        if(score.count<2)continue;
        const size=(owner.hi[1]-owner.lo[1])/d;
        const rank=score.count/owner.points.length*Math.min(1,size+.35);
        if(!best||rank>best.rank)best={zone,owner,p,point:score.point,rank};
      }
    }
    if(best)stops.push(best);if(stops.length>=8)break;
  }
  if(stops.length<2)return [];
  const current=stops.shift(),chapters=[];
  let from=current,pose=walkAim(from.p,from.point);
  const base={speed:1.05,turnRate:36*Math.PI/180};
  while(stops.length){
    stops.sort((a,b)=>walkDistance(from.p,a.p)-walkDistance(from.p,b.p));
    let leg=null,idx=0;
    for(;idx<stops.length;idx++){leg=findWalkPath(scene,from.p,stops[idx].p);if(leg)break}
    if(!leg)break;
    const to=stops.splice(idx,1)[0],soft=softenWalk(scene,leg),end=walkAim(to.p,to.point);
    const lengths=soft.slice(1).map((p,i)=>walkDistance(soft[i],p));
    const total=lengths.reduce((a,b)=>a+b,0);let distance=0;
    const points=[{eye:from.p,...pose}];
    for(let j=1;j<soft.length;j++){
      const n=Math.max(1,Math.ceil(walkDistance(soft[j-1],soft[j])/.10));
      for(let k=1;k<=n;k++){
        const u=total?(distance+lengths[j-1]*k/n)/total:1,w=u*u*(3-2*u);
        points.push({eye:inspectionMix(soft[j-1],soft[j],k/n),yaw:pose.yaw+angleDelta(pose.yaw,end.yaw)*w,pitch:pose.pitch+(end.pitch-pose.pitch)*w});
      }
      distance+=lengths[j-1];
    }
    const ch=timedWalk({...base,name:from.zone+' → '+to.zone,landmark:to.owner.name,continuous:!!chapters.length},points);
    chapters.push({...ch,change:'derived',reason:from.owner.name+' → '+to.owner.name,after:walkTrace(ch.samples)});
    from=to;pose=end;
  }
  return chapters;
}

self.onmessage=async ({data})=>{
  try{
    const scene=await inspectWalkScene({...data,roles:walkRoles(data.text)});
    const route=data.profile?adaptHouseWalk(scene,data.profile,data.reference):discoverWalk(scene);
    self.postMessage({route});
  }catch(error){self.postMessage({error:String(error.message||error)})}
};
