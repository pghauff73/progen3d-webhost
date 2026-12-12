(() => {
  const shell=$('studioShell'), workspace=$('studioWorkspace'), host=$('studioEditorHost');
  const wide=matchMedia('(min-width:760px)');
  const prefs='paper-studio:panes:1';
  let saved={};
  try {saved=JSON.parse(localStorage.getItem(prefs))||{};} catch {}
  function grip(axis,parent) {
    const horizontal=axis==='height';
    const bar=document.createElement('div');
    bar.id='studio-'+axis;
    bar.tabIndex=0;
    bar.setAttribute('role','separator');
    bar.setAttribute('aria-orientation',horizontal?'horizontal':'vertical');
    bar.setAttribute('aria-label','Grammar '+axis);
    bar.setAttribute('aria-controls',horizontal?'codebox':'studioEditorHost');
    bar.title='Drag or use arrow keys to resize. Double click to reset.';
    parent.append(bar);
    const extent=()=>horizontal?innerHeight:workspace.clientWidth;
    const limits=()=>horizontal?[160,Math.max(460,innerHeight*1.4)]:[290,Math.max(290,workspace.clientWidth-358)];
    const size=()=>saved[axis]??(horizontal?Math.max(220,innerHeight*(wide.matches ? .42 : .31)):extent()*.42);
    function update(value=size()) {
      const [min,max]=limits();
      value=Math.round(Math.min(max,Math.max(min,value)));
      shell.style.setProperty('--grammar-'+axis,value+'px');
      bar.setAttribute('aria-valuenow',value);
      bar.setAttribute('aria-valuemin',min);
      bar.setAttribute('aria-valuemax',Math.round(max));
      bar.setAttribute('aria-valuetext',value+' pixels');
    }
    function persist() {
      try{localStorage.setItem(prefs,JSON.stringify(saved));}catch{}
      editor.refresh();viewport.redraw();
    }
    const coord=e=>horizontal?e.clientY:-e.clientX;
    let origin;
    bar.onpointerdown=e=>{
      if(e.button!==0)return;
      bar.setPointerCapture(e.pointerId);
      origin=Number(bar.getAttribute('aria-valuenow'))-coord(e);
      bar.classList.add('dragging');
    };
    bar.onpointermove=e=>{
      if(!bar.hasPointerCapture(e.pointerId))return;
      update(origin+coord(e));
      saved[axis]=Number(bar.getAttribute('aria-valuenow'));
    };
    bar.onlostpointercapture=()=>{bar.classList.remove('dragging');persist();};
    bar.ondblclick=()=>{delete saved[axis];update();persist();};
    bar.onkeydown=e=>{
      const arrows=horizontal?['ArrowUp','ArrowDown']:['ArrowRight','ArrowLeft'];
      const [min,max]=limits();
      if(e.key==='Enter')return bar.ondblclick();
      if(!arrows.includes(e.key)&&!['Home','End'].includes(e.key))return;
      e.preventDefault();
      update(e.key==='Home'?min:e.key==='End'?max:Number(bar.getAttribute('aria-valuenow'))+
        (e.key===arrows[0]?-1:1)*(e.shiftKey?60:16));
      saved[axis]=Number(bar.getAttribute('aria-valuenow')); persist();
    };
    new ResizeObserver(()=>update()).observe(workspace);
    window.addEventListener('resize',()=>update());
    update();
    return bar;
  }
  grip('width',workspace);
  $('codebox').after(grip('height',host));
  if(siteMode==='editor')source.addEventListener('keydown',e=>{
    if((e.ctrlKey||e.metaKey)&&e.key==='Enter'){
      e.preventDefault();e.stopImmediatePropagation();window.siteStudio.onRun?.();
    }
  },true);

  const settings=StudioLighting.settings, panel=$('studioRenderSettings');
  const advanced=document.createElement('section');
  advanced.id='proLighting';
  const heading=text=>{
    const h=document.createElement('h3');h.textContent=text;advanced.append(h);
  };
  function row(text,input) {
    const label=document.createElement('label');
    const caption=document.createElement('span');caption.textContent=text;
    label.append(caption,input);advanced.append(label);
    return caption;
  }
  function change(key,value){settings[key]=value;viewport.redraw();}
  function select(key,title,choices) {
    const field=document.createElement('select');
    field.id='render-'+key;
    for(const [value,text] of choices)field.add(new Option(text,value));
    field.value=String(settings[key]);
    field.onchange=()=>key==='environment'?StudioLighting.load(field.value):
      change(key,typeof settings[key]==='number'?Number(field.value):field.value);
    row(title,field);
    return field;
  }
  function slider(key,title,min,max,step,suffix='') {
    const field=document.createElement('input');
    Object.assign(field,{id:'render-'+key,type:'range',min,max,step,value:settings[key]});
    const caption=row(title,field), output=document.createElement('output');
    caption.append(output);
    function read(){output.textContent=field.value+suffix;}
    field.oninput=()=>{read();change(key,Number(field.value));};
    read();
  }
  function toggle(key,title){
    const field=document.createElement('input');
    Object.assign(field,{type:'checkbox',checked:settings[key],id:'render-'+key});
    field.onchange=()=>change(key,field.checked);
    row(title,field);
  }
  heading('Environment');
  const env=select('environment','Light rig',[['loft','Softbox'],['coast','Coastal sky'],['night','Neon night']]);
  const file=document.createElement('input');
  Object.assign(file,{id:'hdrFile',type:'file',accept:'.hdr'});
  row('Local HDR · 2:1 panorama',file);
  file.onchange=async()=>{
    const image=file.files[0];
    if(!image)return;
    try {
      if(image.size>96*1024*1024)throw Error('Choose an HDR file under 96 MB.');
      const bytes=await image.arrayBuffer();
      if(image!==file.files[0])return;
      env.querySelector('[value=custom]')?.remove();
      const selected=new Option(image.name,'custom',false,true);
      selected.disabled=true;env.add(selected);
      StudioLighting.load('custom',bytes);
    } catch(error){$('hdrStatus').textContent=error.message;}
    finally{file.value='';}
  };
  toggle('showSky','Show environment background');
  slider('rotation','Rotation',-180,180,1,'°');
  slider('strength','Ambient light',0,3,.05,'×');
  slider('reflection','Reflections',0,3,.05,'×');
  heading('Key light and shadows');
  slider('power','Intensity',0,8,.1);
  slider('azimuth','Direction',-180,180,1,'°');
  slider('elevation','Elevation',5,89,1,'°');
  select('shadows','Shadow map',[[0,'Off'],[512,'512 · Fast'],[1024,'1024 · Balanced'],[2048,'2048 · Fine']]);
  slider('softness','Filter radius',0,3,.1,' px');
  toggle('ground','Ground shadow');
  toggle('scene','Include grammar lights');
  const tone=select('tone','Tone mapping',[['filmic','Filmic'],['neutral','Reinhard']]);
  const basics=document.createElement('div');
  basics.className='render-basics';
  for(const id of ['lighting','dynamicRange','exposureEV'])basics.append($(id).closest('.studio-row'));
  const extras=document.createElement('details');
  extras.innerHTML='<summary>Camera and display</summary>';
  extras.append(...panel.children);
  panel.append(basics,advanced,extras);
  function refresh(){
    advanced.hidden=$('lighting').value!=='pbr-pro'||!viewport.graphicsCapabilities().environment;
    tone.disabled=$('dynamicRange').value!=='hdr';
  }
  for(const id of ['lighting','dynamicRange'])$(id).addEventListener('change',refresh);
  $('siteRender')?.addEventListener('click',refresh);
  refresh();
})();
