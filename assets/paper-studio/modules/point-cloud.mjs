// The reactor only needs a small subset of WASI preview 1. It has no filesystem.
export async function analyseCloud(wasm, bytes, las, target, unit) {
  let memory;
  const dv=()=>new DataView(memory.buffer);
  const wasi={
    fd_close:()=>8,fd_seek:()=>8,fd_read:()=>8,
    fd_fdstat_get:()=>8,fd_prestat_get:()=>8,fd_prestat_dir_name:()=>8,
    fd_write(fd,iov,count,written){
      if(fd!==1 && fd!==2)return 8;
      let size=0;
      for(let i=0;i<count;i++) size+=dv().getUint32(iov+8*i+4,true);
      dv().setUint32(written,size,true);return 0;
    },
    environ_sizes_get(count,size){dv().setUint32(count,0,true);dv().setUint32(size,0,true);return 0},
    environ_get:()=>0,proc_exit(code){throw Error('Point-cloud engine exited ('+code+').')},
    clock_time_get(id,precision,pointer){dv().setBigUint64(pointer,BigInt(Date.now())*1000000n,true);return 0}
  };
  const {instance}=await WebAssembly.instantiate(wasm,{wasi_snapshot_preview1:wasi});
  const engine=instance.exports;memory=engine.memory;engine._initialize();
  const input=new Uint8Array(bytes),ptr=engine.malloc(input.length || 1);
  if(!ptr)throw Error('Insufficient memory for point cloud.');
  try{
    new Uint8Array(memory.buffer,ptr,input.length).set(input);
    const result=engine.analyse(ptr,input.length,las?1:0,target,unit);
    const view=new Uint8Array(memory.buffer),end=view.indexOf(0,result);
    if(!result||end<result)throw Error('Invalid response from reconstruction engine.');
    return JSON.parse(new TextDecoder().decode(view.subarray(result,end)));
  }finally{engine.free(ptr)}
}
