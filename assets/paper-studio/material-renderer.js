// Slots 1–6 are workshop textures, 7–26 are site uploads. Each document
// numbers its own Lab recipes from 32. No global recipe registry is needed.
const LabRenderer = (() => {
  const limit=12, start=32;
  function asset(key){
    const p=PaperMaterials.parse(key);
    return p && {id:key,label:PaperMaterials.presets[p.index].name,size:128,slot:start+limit};
  }
  function bind(gl,program,redraw){
    let layers=[],textures=[],worker,queue=[],running=false,capacity=0;
    function allocate(depth){
      for(const texture of textures)gl.deleteTexture(texture);
      textures=[11,12].map((unit,i)=>{
        const texture=gl.createTexture(),target=gl.TEXTURE_2D_ARRAY;
        gl.activeTexture(gl.TEXTURE0+unit);
        gl.bindTexture(target,texture);
        gl.texStorage3D(target,depth===0?1:9,gl.RGBA8,depth?256:1,depth?256:1,depth||1);
        gl.texParameteri(target,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
        if(!depth)gl.uniform1i(gl.getUniformLocation(program,i?'labDetail':'labBase'),unit);
        return texture;
      });
      gl.activeTexture(gl.TEXTURE0);
      capacity=depth;layers=[];
    }
    allocate(0);
    function next(){
      if(running||!queue.length)return;
      if(!worker){
        worker=new Worker('modules/material-worker.js');
        worker.onmessage=({data})=>{
          running=false;
          if(gl.isContextLost())return;
          const slot=layers.indexOf(data.key);
          if(slot!==-1&&!data.error){
            [data.base,data.normal].forEach((pixels,i)=>{
              gl.activeTexture(gl.TEXTURE0+11+i);
              gl.bindTexture(gl.TEXTURE_2D_ARRAY,textures[i]);
              gl.texSubImage3D(gl.TEXTURE_2D_ARRAY,0,0,0,slot,256,256,1,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
              gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
            });
            gl.activeTexture(gl.TEXTURE0);redraw();
          }
          if(data.error)console.warn(data.error);
          next();
        };
        worker.onerror=()=>{worker.terminate();worker=null;running=false;layers=[];};
      }
      running=true;
      worker.postMessage({key:queue.shift(),size:256});
    }
    return {
      dispose(){worker?.terminate();},
      sync(slots){
        const depth=Math.max(...slots.values())+1;
        if(depth>capacity)allocate(depth);
        for(const [key,index] of slots){
          if(layers[index]===key)continue;
          layers[index]=key;
          queue.push(key);
        }
        queue=queue.filter(key=>layers.includes(key));
        next();
      }
    };
  }
  return {asset,bind,start,limit};
})();
