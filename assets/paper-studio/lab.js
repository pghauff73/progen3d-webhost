(() => {
  if(siteMode && siteMode!=='editor')return;
  const {presets,parse,id}=PaperMaterials;
  const launch=document.createElement('button');
  launch.id='materialsLab';
  launch.textContent='Materials';
  launch.title='Materials Lab';
  launch.setAttribute('aria-haspopup','dialog');
  ($('siteRender')||$('studioSaved')).after(launch);
  const dialog=document.createElement('dialog');
  dialog.id='lab';
  dialog.setAttribute('aria-labelledby','labTitle');
  const ranges=[
    ['scale','Structure',1,24,1],['wear','Weathering',0,100,1],
    ['roughness','Roughness',0,1,.01],['metallic','Metalness',0,1,.01],
    ['relief','Relief',0,1,.01],['repeat','Repeat',.1,16,.1],['angle','Rotation',-180,180,1]
  ];
  dialog.innerHTML=`
    <header><div><small>PAPER STUDIO &nbsp; / &nbsp; SURFACES</small><h2 id="labTitle">Materials Lab</h2></div>
    <button id="labClose" aria-label="Close Materials Lab">✕</button></header>
    <div class="lab-body">
      <section class="lab-view">
        <div class="lab-pair"><strong id="labName"></strong>
        <select id="labMap" aria-label="Preview map">
          <option>Shaded</option><option>Base color</option><option>Normal</option><option>Roughness</option><option>Metalness</option><option>Occlusion</option><option>Height</option>
        </select></div>
        <canvas id="labCanvas" width="384" height="384" aria-label="Procedural surface preview"></canvas>
        <div class="lab-pair"><select id="labSize" aria-label="PNG resolution"><option>256</option><option selected>512</option><option>1024</option></select>
        <button id="labExport">Download PNG</button></div>
        <div class="lab-pair"><b>Library</b><span>20 finishes</span></div>
        <div id="labLibrary"></div>
      </section>
      <section class="lab-controls">
        <label>Apply to<select id="labTarget"></select></label>
        <div class="lab-pair"><label>Dark pigment<input type="color" id="labA"></label><label>Light pigment<input type="color" id="labB"></label></div>
        <div class="lab-pair"><label>Seed<input type="number" id="labSeed" min="0" max="65535" step="1" required></label>
        <button id="labRandom">New variation</button></div>
        ${ranges.map(([key,title,min,max,step])=>`<label class="lab-range">${title}<input type="range" id="lab-${key}" min="${min}" max="${max}" step="${step}"><output id="out-${key}"></output></label>`).join('')}
        <label>Coordinates<select id="labMapping"><option value="uv">Mesh UV</option><option value="planar">World planar</option></select></label>
        <small>Preview shows one tile. Repeat and rotation affect the model. Moving models use UV coordinates.</small>
      </section>
    </div>
    <footer><span role="status" id="labState"></span><button id="labApply">Apply to grammar</button></footer>`;
  document.body.append(dialog);
  let draft,maps,snapshot,worker,timer;
  const canvas=$('labCanvas'),state=$('labState'),target=$('labTarget');
  for(const p of presets){
    const button=document.createElement('button');
    button.title=p.name;
    button.setAttribute('aria-label',p.name);
    button.style.background='linear-gradient(125deg,#'+p.a+',#'+p.b+' 55%,#'+p.a+')';
    button.onclick=()=>load(p);
    $('labLibrary').append(button);
  }
  let swatches;
  function generateLibrary(){
    if(swatches)return;
    swatches=new Worker('modules/material-worker.js');
    swatches.onmessage=({data})=>{
      if(data.error)return;
      const sample=document.createElement('canvas');
      sample.width=sample.height=data.size;
      for(let i=3;i<data.base.length;i+=4)data.base[i]=255;
      sample.getContext('2d').putImageData(new ImageData(data.base,data.size),0,0);
      const button=$('labLibrary').children[parse(data.key).index];
      button.style.background='center / cover url('+sample.toDataURL()+')';
      if(button===$('labLibrary').lastElementChild)swatches.terminate();
    };
    for(const p of presets)swatches.postMessage({key:id(p),size:64});
  }
  function load(p,pattern){
    draft={...p};
    $('labName').textContent=p.name;
    $('labA').value='#'+p.a;$('labB').value='#'+p.b;$('labSeed').value=p.seed;
    $('labMapping').value=pattern?.mapping||'uv';
    const values={...p,repeat:pattern?.repeat??1,angle:pattern?Math.atan2(pattern.sn,pattern.cs)*180/Math.PI:0};
    for(const [key] of ranges)$('lab-'+key).value=values[key];
    Array.from($('labLibrary').children).forEach((b,i)=>b.setAttribute('aria-pressed',i===p.index));
    update();
  }
  function update(){
    clearTimeout(timer);
    $('labApply').disabled=true;$('labExport').disabled=true;
    if(!$('labSeed').checkValidity()){state.textContent='Use a whole seed from 0 to 65535.';return;}
    for(const [key] of ranges){
      draft[key]=Number($('lab-'+key).value);
      $('out-'+key).textContent=draft[key]+(key==='angle'?'°':key==='wear'?'%':'');
    }
    draft.a=$('labA').value.slice(1);draft.b=$('labB').value.slice(1);
    draft.seed=Number($('labSeed').value);
    const key=id(draft),size=Number($('labSize').value);
    if(maps?.key===key&&maps.size===size){paint();return;}
    state.textContent='Generating maps…';
    timer=setTimeout(()=>{
      worker?.terminate();
      worker=new Worker('modules/material-worker.js');
      worker.onerror=()=>state.textContent='Material worker unavailable. Reopen to retry.';
      worker.onmessage=({data})=>{
        if(key!==id(draft)||size!==Number($('labSize').value)||!$('labSeed').checkValidity())return;
        if(data.error){state.textContent=data.error;return;}
        maps=data;paint();
      };
      worker.postMessage({key,size});
    },110);
  }
  // Preview and PNG use the same linear roughness, metal and slope decoding as the GPU.
  function paint(){
    const {base,normal,height,size}=maps,mode=$('labMap').value;
    canvas.width=canvas.height=size;
    const ctx=canvas.getContext('2d'),image=ctx.createImageData(size,size),out=image.data;
    for(let i=0;i<size*size;i++){
      const j=i*4;
      const x=(128-normal[j])/127*draft.relief,y=(128-normal[j+1])/127*draft.relief;
      const z=1/Math.hypot(x,y,1),ao=normal[j+3]/255;
      const r=Math.max(0,Math.min(1,draft.roughness+base[j+3]/255-.5)),m=draft.metallic*normal[j+2]/255;
      const value=mode==='Height'?height[i]:mode==='Occlusion'?ao*255:mode==='Metalness'?m*255:r*255;
      if(mode==='Normal'){
        out[j]=128+127*x*z;out[j+1]=128-127*y*z;out[j+2]=128+127*z;
      }else if(mode==='Shaded'){
        const light=Math.max(0,(.68-.5*x-.54*y)*z);
        const lobe=Math.max(0,1-Math.abs((i%size)/size+i/(size*size)*.48-.7+x*.28+y*.2));
        const gloss=Math.pow(lobe,3+24*(1-r))*(1-.7*r);
        for(let c=0;c<3;c++)out[j+c]=base[j+c]*((.36+.83*light)*ao*(1-.47*m)+gloss*m)+gloss*(35+65*m);
      }else for(let c=0;c<3;c++)out[j+c]=mode==='Base color'?base[j+c]:value;
      out[j+3]=255;
    }
    ctx.putImageData(image,0,0);
    $('labExport').disabled=false;
    $('labApply').disabled=!target.value||snapshot.dirty||snapshot.busy;
    state.textContent=$('labApply').disabled?'Build a model before applying.':size+' × '+size+' · '+mode;
  }
  function sample(){
    const item=snapshot.model?.items.find(item=>matches(item));
    const p=parse(item?.pattern?.id);
    if(p)load({...p,metallic:surfaceMetallic(item),roughness:item.roughness??p.roughness,relief:item.relief??p.relief},item.pattern);
    else load(presets[0]);
  }
  const selector=item=>'rule:'+(item.grammarRule||item.rule);
  const matches=item=>target.value.toLowerCase()===selector(item).toLowerCase()||
    target.value.toLowerCase()===item.material.toLowerCase();
  launch.onclick=()=>{
    studioUI.close();
    snapshot=studioRead();
    const items=snapshot.model?.items||[],active=items[snapshot.selection?.first??0];
    target.replaceChildren();
    const counts=new Map();
    for(const item of items){
      for(const key of [selector(item),item.material]){
        if(/^(?:rule:)?[A-Za-z_]\w*$/.test(key))counts.set(key,(counts.get(key)||0)+1);
      }
    }
    for(const [key,count] of counts)target.add(new Option((key.startsWith('rule:')?'Rule · '+key.slice(5):'Material · '+key)+' · '+count+' part'+(count===1?'':'s'),key));
    if(active&&counts.has(selector(active)))target.value=selector(active);
    if(!target.length)target.add(new Option('No named rules',''));
    dialog.showModal();generateLibrary();sample();dialog.scrollTop=0;
  };
  target.onchange=sample;
  dialog.oninput=e=>{if(e.target!==target)update();};
  $('labRandom').onclick=()=>{$('labSeed').value=crypto.getRandomValues(new Uint16Array(1))[0];update();};
  $('labClose').onclick=()=>dialog.close();
  dialog.onclose=()=>{clearTimeout(timer);worker?.terminate();maps=null;};
  $('labExport').onclick=()=>{const link=document.createElement('a');
    link.download=draft.name.replaceAll(' ','-')+'-'+draft.seed+'-'+$('labMap').value+'.png';
    link.href=canvas.toDataURL();link.click();};
  $('labApply').onclick=()=>{
    const now=studioRead();
    if(now.dirty||now.busy||snapshot.documentId!==now.documentId||snapshot.source!==now.source){
      state.textContent='Draft changed. Build and reopen Materials Lab.';return;
    }
    if(!target.value.startsWith('rule:')){
      const textures=readTextureRules(now.source),surfaces=readSurfaceRules(now.source);
      const blocked=now.model.items.filter(matches).filter(item=>[item.rule,item.grammarRule].some(name=>
        name&&(textures.rules.has(name.toLowerCase())||surfaces.rules.has(name.toLowerCase()))));
      if(blocked.length){state.textContent='A rule overrides this material. Select its rule instead.';return;}
    }
    const keys=new Set(now.model.items.filter(item=>!matches(item)&&parse(item.pattern?.id)).map(item=>item.pattern.id));
    if(keys.add(id(draft)).size>LabRenderer.limit){state.textContent='Limit of 12 different Lab textures. Reuse an existing finish.';return;}
    const p={id:id(draft),mapping:$('labMapping').value,repeat:draft.repeat,angle:draft.angle};
    const color=[0,2,4].map(i=>(parseInt(draft.a.slice(i,i+2),16)+parseInt(draft.b.slice(i,i+2),16))/510);
    const item=now.model.items.find(item=>matches(item));
    const text=studioSurfaceSource(now.source,target.value,{...draft,pattern:p,color,opacity:item?.alpha??1});
    if(encoder.encode(text).length>maximumSourceBytes){state.textContent='Grammar would exceed 2 MiB.';return;}
    dialog.close();
    studioUI.sourceChange(text,true);
  };
})();
