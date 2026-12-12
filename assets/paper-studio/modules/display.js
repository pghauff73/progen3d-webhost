import * as T from './vendor/three.module.js';
import {OrbitControls} from './vendor/OrbitControls.js';
export {T};
export function makeView(stage,onPick) {
  const renderer=new T.WebGLRenderer({antialias:true,alpha:false});
  renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.75));
  renderer.outputColorSpace=T.SRGBColorSpace;
  stage.append(renderer.domElement);
  const scene=new T.Scene(), camera=new T.PerspectiveCamera(42,1,.01,1000);
  scene.background=new T.Color(0x132025);
  const controls=new OrbitControls(camera,renderer.domElement);
  controls.enableDamping=false;
  scene.add(new T.HemisphereLight(0xe5f4ff,0xa69688,1.65));
  const sun=new T.DirectionalLight(0xfff2df,2.8);sun.position.set(-3,6,4);scene.add(sun);
  const rim=new T.DirectionalLight(0xc0d8ff,1.7);rim.position.set(4,3,-3);scene.add(rim);
  let model=new T.Group(), frame=0;scene.add(model);
  function draw(){if(!frame)frame=requestAnimationFrame(()=>{frame=0;renderer.render(scene,camera)})}
  controls.addEventListener('change',draw);
  function resize(){const w=stage.clientWidth,h=stage.clientHeight;if(!w||!h)return;
    renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();draw();}
  new ResizeObserver(resize).observe(stage);
  let cameraFrame=0;
  function stopCamera(){cancelAnimationFrame(cameraFrame);cameraFrame=0}
  controls.addEventListener('start',stopCamera);
  renderer.domElement.addEventListener('wheel',stopCamera,{passive:true});
  function fit(target=model,animate=false){
    stopCamera();
    const bounds=new T.Box3().setFromObject(target);
    if(bounds.isEmpty())return;
    const sphere=bounds.getBoundingSphere(new T.Sphere()),radius=Math.max(.005,sphere.radius);
    const half=Math.min(Math.atan(Math.tan(camera.fov*Math.PI/360)*camera.aspect),camera.fov*Math.PI/360);
    const distance=radius*1.06/Math.sin(half);
    const direction=animate?camera.position.clone().sub(controls.target):new T.Vector3(1,.65,1.25);
    if(direction.lengthSq()<1e-8)direction.set(1,.65,1.25);
    const end=sphere.center.clone().addScaledVector(direction.normalize(),distance);
    const full=new T.Box3().setFromObject(model).getBoundingSphere(new T.Sphere()).radius||radius;
    camera.near=Math.max(.0001,radius/1000);camera.far=Math.max(full*75,distance*5);
    controls.minDistance=Math.max(radius*.015,camera.near*4);controls.maxDistance=camera.far*.7;
    camera.updateProjectionMatrix();
    if(!animate||matchMedia('(prefers-reduced-motion: reduce)').matches){
      camera.position.copy(end);controls.target.copy(sphere.center);controls.update();draw();return;
    }
    const eye=camera.position.clone(),look=controls.target.clone(),start=performance.now();
    function move(now){
      const t=Math.min(1,(now-start)/360),u=t*t*(3-2*t);
      camera.position.lerpVectors(eye,end,u);controls.target.lerpVectors(look,sphere.center,u);
      controls.update();draw();cameraFrame=t<1?requestAnimationFrame(move):0;
    }
    cameraFrame=requestAnimationFrame(move);
  }
  function replace(group,resetCamera=true){
    stopCamera();
    scene.remove(model);
    const geometries=new Set(),materials=new Set();
    model.traverse(o=>{if(o.geometry)geometries.add(o.geometry);if(o.material)materials.add(o.material)});
    geometries.forEach(item=>item.dispose());materials.forEach(item=>item.dispose());
    model=group;scene.add(group);resize();if(resetCamera)fit();draw();
  }
  const ray=new T.Raycaster();let down=null;
  renderer.domElement.addEventListener('pointerdown',e=>{down=e.isPrimary?[e.clientX,e.clientY]:null});
  renderer.domElement.addEventListener('pointercancel',()=>{down=null});
  renderer.domElement.addEventListener('pointerup',e=>{
    if(!down||Math.hypot(e.clientX-down[0],e.clientY-down[1])>5||!onPick){down=null;return}
    down=null;const r=renderer.domElement.getBoundingClientRect();
    ray.setFromCamera({x:2*(e.clientX-r.left)/r.width-1,y:1-2*(e.clientY-r.top)/r.height},camera);
    const hit=ray.intersectObjects(model.children,true).find(h=>h.object.visible&&h.object.userData.part!==undefined);
    if(hit)onPick(hit.object.userData.part);
  });
  renderer.domElement.addEventListener('webglcontextrestored',draw);
  function cover(){
    if(renderer.getContext().isContextLost()||!model.children.length)throw Error('A visible 3D model is required for a cover.');
    const width=320,height=208,ratio=width/height;
    const bounds=new T.Box3().setFromObject(model),sphere=bounds.getBoundingSphere(new T.Sphere());
    if(bounds.isEmpty())throw Error('The build has no drawable geometry.');
    const radius=Math.max(.001,sphere.radius),direction=new T.Vector3(1,.65,1.25).normalize();
    const cam=new T.OrthographicCamera(-1,1,1,-1,.01*radius,8*radius);
    cam.position.copy(sphere.center).addScaledVector(direction,3*radius);cam.lookAt(sphere.center);cam.updateMatrixWorld();
    // Fit transformed geometry bounds in camera space, including separated assemblies.
    const projected=new T.Box3(),local=new T.Box3(),matrix=new T.Matrix4();
    model.traverse(o=>{if(o.geometry){if(!o.geometry.boundingBox)o.geometry.computeBoundingBox();
      matrix.multiplyMatrices(cam.matrixWorldInverse,o.matrixWorld);
      projected.union(local.copy(o.geometry.boundingBox).applyMatrix4(matrix));}});
    const center=projected.getCenter(new T.Vector3()),size=projected.getSize(new T.Vector3());
    const half=Math.max(radius*1e-6,size.y/2,size.x/(2*ratio))*1.10;
    cam.left=center.x-half*ratio;cam.right=center.x+half*ratio;cam.bottom=center.y-half;cam.top=center.y+half;cam.updateProjectionMatrix();
    const oldSize=renderer.getSize(new T.Vector2()),pixelRatio=renderer.getPixelRatio(),glow=new Map();
    model.traverse(o=>{const e=o.material?.emissive;if(e&&!glow.has(e)){glow.set(e,e.clone());e.setHex(0)}});
    try {
      renderer.setPixelRatio(1);renderer.setSize(width,height,false);renderer.render(scene,cam);
      return renderer.domElement.toDataURL('image/webp',.88);
    } finally {
      for(const [e,c] of glow)e.copy(c);
      renderer.setPixelRatio(pixelRatio);renderer.setSize(oldSize.x,oldSize.y,false);draw();
    }
  }
  return {draw,replace,fit,cover};
}
