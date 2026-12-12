// WebGL 2 lighting resources are owned by the active viewport context.
const StudioLighting = (() => {
  const settings={environment:'loft',strength:1,reflection:1,rotation:0,azimuth:-48,elevation:52,
    power:3.2,shadows:1024,softness:1.2,scene:true,ground:true,showSky:false,tone:'filmic'};
  let environment,worker,redraw=()=>{},notice='Preparing studio environment…';
  function load(name,file) {
    worker?.terminate();
    const active=new Worker('modules/environment-worker.js');
    worker=active;
    notice='Filtering light…';
    redraw();
    function finish(data) {
      if(worker!==active)return;
      active.terminate(); worker=null;
      if(data.error) notice=data.error;
      else {environment=data;settings.environment=name;notice='';}
      redraw();
    }
    active.onerror=()=>finish({error:'Environment unavailable. Using previous lighting.'});
    active.onmessage=e=>finish(e.data);
    active.postMessage({name,file},file?[file]:[]);
  }

  const shader=`
    uniform highp samplerCube radianceCube, diffuseCube;
    uniform highp sampler2DShadow shadowDepth;
    uniform vec4 lightBox, sunPower, envParams;
    uniform mat3 lightBasis;
    uniform vec3 shadowParams;
    uniform highp vec3 center,right,up,eye,scale;
    uniform highp float distanceToEye,perspective;
    uniform float floorY,showSky;
    vec3 rotateSky(vec3 d){
      return vec3(envParams.z*d.x-envParams.w*d.z,d.y,envParams.w*d.x+envParams.z*d.z);
    }
    vec3 skyColour(vec2 ndc) {
      vec2 uv=ndc/(perspective>.5?scale.xy:vec2(sign(scale.x),1.)*2.);
      vec3 ray=normalize(-eye+right*uv.x+up*uv.y);
      vec3 hdr=textureLod(radianceCube,rotateSky(ray),0.).rgb*envParams.x;
      return hdrEnabled>.5?hdr:pow(hdr/(1.+hdr),vec3(1./2.2));
    }
    float visibility(vec3 p,float cosine){
      if(shadowParams.x==0.)return 1.;
      vec3 q=(lightBasis*(p-lightBox.xyz))*lightBox.w*.5+.5;
      if(any(lessThan(q.xy,vec2(0.)))||any(greaterThan(q.xy,vec2(1.))))return 1.;
      q.z-=shadowParams.x*(.55+1.65*(1.-clamp(cosine,0.,1.)));
      float sum=0.;
      for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++)
        sum+=texture(shadowDepth,q+vec3(vec2(i,j)*shadowParams.x*shadowParams.y,0.));
      return sum/9.;
    }
    float groundLight(vec2 ndc){
      if(shadowParams.z<.5||shadowParams.x==0.)return 1.;
      vec3 offset=right*ndc.x/scale.x+up*ndc.y/scale.y;
      vec3 origin=center+mix(offset,eye*distanceToEye,perspective);
      vec3 ray=-eye+offset*perspective;
      if(ray.y>=-.0001)return 1.;
      float t=(floorY-origin.y)/ray.y;
      if(perspective>.5&&t<=0.)return 1.;
      vec3 hit=origin+t*ray;
      float fade=1.-smoothstep(1.,2.8,length(hit.xz-lightBox.xz)*lightBox.w);
      return 1.-.34*fade*(1.-visibility(hit,sunPower.y));
    }
    vec3 imageLighting(vec3 n,vec3 v,vec3 albedo,float metal,float rough){
      float nv=clamp(dot(n,v),.001,1.);
      vec3 f0=mix(vec3(.04),albedo,metal);
      vec3 fresnel=f0+(max(vec3(1.-rough),f0)-f0)*pow(1.-nv,5.);
      vec3 diffuse=texture(diffuseCube,rotateSky(n)).rgb*albedo*(1.-metal)*(1.-fresnel);
      // Split-sum approximation of the integrated GGX response.
      vec4 r=rough*vec4(-1.,-.0275,-.572,.022)+vec4(1.,.0425,1.04,-.04);
      float a=min(r.x*r.x,exp2(-9.28*nv))*r.x+r.y;
      vec2 ab=vec2(-1.04,1.04)*a+r.zw;
      vec3 reflected=textureLod(radianceCube,rotateSky(reflect(-v,n)),rough*5.).rgb;
      return envParams.x*(diffuse+envParams.y*reflected*max(vec3(0.),f0*ab.x+ab.y));
    }`;

  function depthProgram(gl) {
    const program=gl.createProgram();
    const vertex=`#version 300 es
      layout(location=0) in vec3 position;
      uniform vec4 bounds;
      uniform mat3 basis;
      void main(){gl_Position=vec4(basis*(position-bounds.xyz)*bounds.w,1.);}`;
    for(const [type,code] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,'#version 300 es\nvoid main(){}']]) {
      const s=gl.createShader(type);
      gl.shaderSource(s,code); gl.compileShader(s);
      if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));
      gl.attachShader(program,s);gl.deleteShader(s);
    }
    gl.linkProgram(program);
    if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
    return program;
  }

  function create(gl,program,schedule) {
    redraw=schedule;
    if(!environment&&!worker)load('loft');
    const loc=name=>gl.getUniformLocation(program,name);
    const uniforms={};
    for(const name of ['lightBox','sunPower','envParams','lightBasis','shadowParams','floorY','showSky'])uniforms[name]=loc(name);
    const cube=gl.createTexture(), sky=gl.createTexture(), depth=gl.createTexture();
    const fb=gl.createFramebuffer(),vao=gl.createVertexArray(),pass=depthProgram(gl);
    const boxLocation=gl.getUniformLocation(pass,'bounds'),basisLocation=gl.getUniformLocation(pass,'basis');
    gl.uniform1i(loc('radianceCube'),8);gl.uniform1i(loc('diffuseCube'),9);gl.uniform1i(loc('shadowDepth'),10);
    let resident=null,size=0,valid=false,last=null,passes=0;
    const fallback=Array.from({length:6},()=>new Float32Array([.28,.3,.35,1]));
    function bindCube(unit,id,levels) {
      gl.activeTexture(gl.TEXTURE0+unit);
      const target=gl.TEXTURE_CUBE_MAP;
      gl.bindTexture(target,id);
      if(resident===environment)return;
      levels.forEach((faces,level)=>faces.forEach((pixels,face)=>{
        const side=Math.sqrt(pixels.length/4);
        gl.texImage2D(gl.TEXTURE_CUBE_MAP_POSITIVE_X+face,level,gl.RGBA16F,side,side,0,gl.RGBA,gl.FLOAT,pixels);
      }));
      gl.texParameteri(target,gl.TEXTURE_MAX_LEVEL,levels.length-1);
      gl.texParameteri(target,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(target,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
      for(const axis of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T,gl.TEXTURE_WRAP_R])gl.texParameteri(target,axis,gl.CLAMP_TO_EDGE);
    }
    function allocate(n) {
      const t=gl.TEXTURE_2D;
      gl.texImage2D(t,0,gl.DEPTH_COMPONENT24,n,n,0,gl.DEPTH_COMPONENT,gl.UNSIGNED_INT,null);
      gl.texParameteri(t,gl.TEXTURE_COMPARE_MODE,gl.COMPARE_REF_TO_TEXTURE);
      gl.texParameteri(t,gl.TEXTURE_COMPARE_FUNC,gl.LEQUAL);
      for(const filter of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(t,filter,gl.LINEAR);
      for(const axis of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(t,axis,gl.CLAMP_TO_EDGE);
      gl.bindFramebuffer(gl.FRAMEBUFFER,fb);
      gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,t,depth,0);
      gl.drawBuffers([gl.NONE]);gl.readBuffer(gl.NONE);
      valid=gl.checkFramebufferStatus(gl.FRAMEBUFFER)===gl.FRAMEBUFFER_COMPLETE;
      size=n;last=null;
      gl.bindFramebuffer(gl.FRAMEBUFFER,null);
    }
    function prepare(enabled,geometry,buffer,items,visible,first,end,ground) {
      gl.useProgram(program);
      bindCube(8,cube,environment?.levels||[fallback]);
      bindCube(9,sky,[environment?.diffuse||fallback]);
      resident=environment;
      gl.activeTexture(gl.TEXTURE10);gl.bindTexture(gl.TEXTURE_2D,depth);
      const s=settings,deg=Math.PI/180;
      const az=s.azimuth*deg,el=s.elevation*deg,rot=s.rotation*deg;
      const x=Math.sin(az),z=Math.cos(az),y=Math.sin(el),c=Math.cos(el);
      const basis=[z,-x*y,-x*c, 0,c,-y, -x,-z*y,-z*c];
      const n=enabled&&geometry?s.shadows:0;
      if(size!==(n||1))allocate(n||1);
      const bounds=geometry?[...geometry.center,.99/geometry.radius]:[0,0,0,1];
      if(n&&valid&&(!last||last.geometry!==geometry||last.visible!==visible||last.first!==first||
         last.end!==end||last.az!==az||last.el!==el)) {
        gl.bindFramebuffer(gl.FRAMEBUFFER,fb);gl.viewport(0,0,n,n);
        gl.useProgram(pass);gl.bindVertexArray(vao);
        gl.enable(gl.DEPTH_TEST);gl.depthMask(true);gl.clear(gl.DEPTH_BUFFER_BIT);
        gl.uniform4fv(boxLocation,bounds);gl.uniformMatrix3fv(basisLocation,false,basis);
        gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.enableVertexAttribArray(0);
        gl.vertexAttribPointer(0,3,gl.FLOAT,false,24,0);
        gl.enable(gl.POLYGON_OFFSET_FILL);gl.polygonOffset(1,1);
        const offsets=geometry.solidOffsets;
        let start=first;
        for(let i=first;i<=end;i++){
          if(i<end&&(!visible||visible.has(i))&&!(items[i].alpha<1))continue;
          if(i>start)gl.drawArrays(gl.TRIANGLES,offsets[start],offsets[i]-offsets[start]);
          start=i+1;
        }
        gl.disable(gl.POLYGON_OFFSET_FILL);gl.bindVertexArray(null);
        gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.useProgram(program);
        last={geometry,visible,first,end,az,el};passes++;
      }
      gl.uniform4fv(uniforms.lightBox,bounds);
      gl.uniformMatrix3fv(uniforms.lightBasis,false,basis);
      gl.uniform4f(uniforms.sunPower,x*c,y,z*c,s.power);
      gl.uniform4f(uniforms.envParams,s.strength,s.reflection,Math.cos(rot),Math.sin(rot));
      gl.uniform3f(uniforms.shadowParams,n&&valid&&s.power>0?1/n:0,s.softness,ground&&s.ground?1:0);
      gl.uniform1f(uniforms.showSky,s.showSky?1:0);
      gl.uniform1f(uniforms.floorY,geometry?geometry.center[1]-geometry.span[1]/2:0);
      gl.activeTexture(gl.TEXTURE0);
    }
    return {prepare,invalidate(){last=null;},info:()=>({environment:settings.environment,ready:!!resident,passes,
      size:valid&&size>1?size:0,message:!valid?'Depth map unavailable':notice})};
  }
  return {shader,create,settings,load};
})();
