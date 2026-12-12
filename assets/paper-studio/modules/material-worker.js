importScripts('materials.js');
self.onmessage=({data})=>{
  try{
    const maps=PaperMaterials.bake(data.key,data.size);
    postMessage(maps,[maps.base.buffer,maps.normal.buffer,maps.height.buffer]);
  }catch(error){postMessage({error:error.message,key:data.key});}
};
