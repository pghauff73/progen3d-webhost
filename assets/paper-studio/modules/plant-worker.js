import {analyseCloud} from './point-cloud.mjs';
self.onmessage=async({data})=>{
  try {
    const response=await fetch('vegetation.wasm');
    if(!response.ok)throw Error('The reconstruction engine is unavailable.');
    const result=await analyseCloud(await response.arrayBuffer(),data.bytes,data.las,data.target,data.unit);
    postMessage({result});
  }catch(error){postMessage({error:error.message})}
};
