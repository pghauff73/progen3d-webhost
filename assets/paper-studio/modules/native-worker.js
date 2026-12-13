// Worker owns the compiler heap. Only finished, diagnostic-free meshes reach the viewer.
importScripts('native-engine.js','reuse-language.js');
const reuseEntries=new Map();
async function reuseEntry(ref){
  if(reuseEntries.has(ref))return reuseEntries.get(ref);
  const reply=await fetch('reuse/entry?ref='+encodeURIComponent(ref));
  if(!reply.ok)throw Error(reply.status===404?'Unknown database reference':'Database unavailable');
  const record=await reply.json();reuseEntries.set(ref,record);return record;
}
let engine;
const loaded=new Set();
async function compileScene(data){
  try{
    if(/^\s*[a-z]\w*\s*\(\s*([a-z]\w*)\s*\)\s*\1\s*:/im.test(data.source)||/^\s*(?:[a-z]\w*\s*->\s*[a-z]\w*\s*\(\s*\)\s*(?:\d+\s*)?:|[a-z]\w*\s*\(\s*\)\s*(?:(?:\d+\s*)?:|->))/im.test(data.source)){
      if(typeof Paper5==='undefined')importScripts('../paper5.js?v=502');
      const {gear}=Paper5.compile(data.source);
      const resolved=await Paper5.resolve(gear,source=>compileNative({...data,source}));
      const response=await compileNative({...data,source:resolved.source});
      response.measures=resolved.measures;
      if(data.previewFold)response.nativeSource=resolved.source;
      return response;
    }
    return compileNative(data);
  }catch(e){return {id:data.id,error:e.message||String(e)}}
}
async function compileNative(data){
  try{
    if(!engine)engine=createProgenNative({print:()=>{},printErr:()=>{}});
    const core=await engine;
    const linked=await ReuseLanguage.expand(data.source,reuseEntry);
    const source=linked?linked.source:data.source;
    const bytes=new TextEncoder().encode(source);
    if(bytes.length>2097152)throw Error('Grammar exceeds the 2 MiB mobile limit.');
    const keys=new Set(source.match(/MCSMv22(?:Reference|Track|Aero|Crossover)(?:FixedBody|ClosuresClosed|ClosuresOpen|GlassClosed|GlassOpen|Suspension|NominalTyre|TyreSweep)Mesh\b/g)||[]);
    for(const key of keys){
      if(loaded.has(key))continue;
      const response=await fetch('meshes/'+key+'.mesh');if(!response.ok)throw Error('Missing registered mesh '+key);
      core.FS.mkdirTree('/meshes');core.FS.writeFile('/meshes/'+key+'.mesh',new Uint8Array(await response.arrayBuffer()));loaded.add(key);
    }
    const ptr=core._malloc(bytes.length||1);
    if(!ptr)throw Error('The grammar input could not be allocated.');
    let result,buffer,optionsPtr=0;
    try {
      core.HEAPU8.set(bytes,ptr);
      const options = new TextEncoder().encode(JSON.stringify(data.options || {})+'\0');
      optionsPtr=core._malloc(options.length);
      if(!optionsPtr)throw Error('The preview settings could not be allocated.');
      core.HEAPU8.set(options,optionsPtr);
      result=JSON.parse(core.UTF8ToString(core._scene_compile_options(ptr,bytes.length,data.seed,data.time,optionsPtr)));
      if(result.ok){const start=core._scene_vertices()>>>2;buffer=core.HEAPF32.slice(start,start+result.floats).buffer;}
    }finally{core._free(optionsPtr);core._free(ptr)}
    if(linked)ReuseLanguage.remap(result,linked.ranges);
    return {id:data.id,result,buffer};
  }catch(e){return {id:data.id,error:e.message||String(e),reuseLine:e.reuseLine}}
}
self.onmessage=async({data})=>{
  const response=await compileScene(data);
  postMessage(response,response.buffer?[response.buffer]:[]);
};
