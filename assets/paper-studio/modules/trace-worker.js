// Reuse the scene compiler in an isolated worker so sampling cannot change the live pose.
importScripts('native-worker.js?v=085');
self.onmessage = async ({data}) => {
  const {source,seed,mode,time,duration,options} = data;
  const rows = ['sample_s,grammar_s,physics_s,parts,bounds_center_x,bounds_center_y,bounds_center_z,airflow_fx_N,airflow_fy_N,airflow_fz_N'];
  let first, distance=0;
  try {
    for (let i=0; i<=20; i++) {
      const t = duration*i/20;
      const request = {id:i,source,seed,time:mode==='grammar'?t:time,
        options:mode==='physics'?{...options,physicsTime:t}:options};
      const {result,buffer,error} = await compileScene(request);
      if (!result?.ok) throw Error(error || result?.issues?.[0]?.message || 'Sample failed');
      if (mode==='physics' && !Number.isFinite(result.physicsTime)) throw Error('Physics replay unavailable');
      const vertices = new Float32Array(buffer);
      if (!vertices.length) throw Error('No geometry at '+t+' s');
      const low=[Infinity,Infinity,Infinity], high=[-Infinity,-Infinity,-Infinity];
      for (let j=0; j<vertices.length; j+=8) for (let k=0;k<3;k++) {
        low[k]=Math.min(low[k],vertices[j+k]);
        high[k]=Math.max(high[k],vertices[j+k]);
      }
      const center = low.map((v,k)=>(v+high[k])/2);
      first ??= center;
      distance = Math.max(distance,Math.hypot(...center.map((v,k)=>v-first[k])));
      const forces = result.parts.filter(p=>p.airflow?.force);
      const net = [0,1,2].map(k=>forces.length ? forces.reduce((sum,p)=>sum+p.airflow.force[k],0) : '');
      rows.push([t,request.time,result.physicsTime,result.parts.length,...center,...net].join(','));
      postMessage({progress:'Sampling '+(i+1)+' / 21'});
    }
    postMessage({summary:'21 samples · maximum bounds-centre displacement '+distance.toPrecision(5)+' model units',csv:rows.join('\n')});
  } catch(error) { postMessage({error:error.message}); }
};
