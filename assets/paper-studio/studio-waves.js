const studioWaveFamilies = {
  touch: ['#00cde5','#486aff','#ed32b1'],
  command: ['#a73bff','#e73baf','#ff9340'],
  build: ['#8659ff','#3569ff','#10cce9'],
  accepted: ['#00ac9b','#39cf7c','#98d51f'],
  simulation: ['#eb4097','#ff793e','#f6b921'],
  camera: ['#544aff','#7563ff','#18cfd8'],
  material: ['#cc42ed','#ef5399','#f49d38'],
  document: ['#008fbf','#1ab6cc','#49cda7'],
  cancel: ['#586385','#9471b4','#808494'],
  failure: ['#bc2566','#f45b40','#ee9244']
};

function studioWaveFrame(progress, inward=false) {
  const t=Math.max(0,Math.min(1,progress)), ease=1-(1-t)**3;
  return {radius:inward?1-.69*ease:.19+.81*ease,
    inner:.12+.68*ease, twist:(inward?-1:1)*23*ease,
    opacity:(1-t*t)*.87};
}

// Smooth closed Catmull–Rom contour, slightly asymmetric like ink spreading on paper.
function studioInkContour(lobes, amplitude, phase) {
  const points=Array.from({length:24},(_,i)=>{
    const a=2*Math.PI*i/24, r=38+amplitude*Math.sin(lobes*a+phase)+2*Math.cos(3*a-phase);
    return [r*Math.cos(a),r*Math.sin(a)];
  });
  const at=i=>points[(i+points.length)%points.length];
  const pair=p=>p.map(x=>x.toFixed(2)).join(' ');
  let path='M'+pair(at(0));
  for(let i=0;i<points.length;i++){
    const a=at(i-1),b=at(i),c=at(i+1),d=at(i+2);
    path+='C'+pair(b.map((v,k)=>v+(c[k]-a[k])/6))+' '+pair(c.map((v,k)=>v-(d[k]-b[k])/6))+' '+pair(c);
  }
  return path+'Z';
}
const studioInkEdges=[studioInkContour(5,4,.7),studioInkContour(4,3,2.4)];
function studioInkMarkup(id,colours) {
  const paint='url(#'+id+')';
  return '<defs><linearGradient id="'+id+'" x1="0%" y1="90%" x2="100%" y2="10%">'+
    '<stop stop-color="'+colours[0]+'"/><stop offset=".46" stop-color="'+colours[1]+'"/><stop offset="1" stop-color="'+colours[2]+'"/></linearGradient></defs>'+
    '<g fill="none" stroke="'+paint+'" stroke-linecap="round"><path d="'+studioInkEdges[0]+'" stroke-width="4.1"/>'+
    '<path d="'+studioInkEdges[1]+'" stroke-width="1.8" opacity=".84"/>'+
    '<circle cx="33" cy="-30" r="2" fill="'+colours[2]+'" stroke="none"/>'+
    '<circle cx="-41" cy="12" r="1.5" fill="'+colours[0]+'" stroke="none"/></g>'+
    '<g fill="none" stroke="'+colours[0]+'" stroke-width="2.2"><path d="'+studioInkEdges[1]+'"/></g>';
}

function makeStudioWaves(doc,win) {
  const contacts=new Map(), active=[], lastDraw=new Map();
  const reduce=win.matchMedia?.('(prefers-reduced-motion: reduce)');
  const forced=win.matchMedia?.('(forced-colors: active)');
  const now=()=>performance.now();
  let quiet=false,foreground=true,frame=0,lastFrame=-Infinity,sequence=0,lastStill=-Infinity,record=null;
  // Frame spacing is measured between completed camera paints in the same continuous segment.
  // Only the last 600 intervals are retained for p95; totals and the maximum span the session.
  let startedAt=0,visibleSince=null,foregroundMs=0,previousPaint=null,paintMode='';
  let sumMs=0,intervalCount=0,slowCount=0,maxMs=0,intervals=[],nextInterval=0,endedAt=null;
  const visible=()=>foreground&&!doc.hidden;
  function visibility(){
    if(!record?.running)return;
    const t=now();
    if(visible()){if(visibleSince===null)visibleSince=t}
    else if(visibleSince!==null){foregroundMs+=t-visibleSince;visibleSince=null;previousPaint=null}
  }
  function cameraPaint(mode){
    if(!record?.running)return;
    if(!mode||!visible()){previousPaint=null;return}
    const t=now();
    if(previousPaint!==null&&mode===paintMode&&t>previousPaint){
      const dt=t-previousPaint;
      sumMs+=dt;intervalCount++;if(dt>50)slowCount++;maxMs=Math.max(maxMs,dt);
      intervals[nextInterval]=dt;nextInterval=(nextInterval+1)%600;
    }
    previousPaint=t;paintMode=mode;
  }
  function recording(){
    if(!record)return null;
    const t=endedAt??now(), sorted=intervals.slice().sort((a,b)=>a-b);
    const round=n=>Math.round(n*10)/10;
    return {...record,events:{...record.events},timeline:record.timeline.map(item=>({...item})),
      elapsedMs:round(t-startedAt),foregroundMs:round(foregroundMs+(visibleSince===null?0:t-visibleSince)),
      cameraPacing:{intervals:intervalCount,recentIntervals:sorted.length,meanMs:intervalCount?round(sumMs/intervalCount):null,
        p95RecentMs:sorted.length?round(sorted[Math.ceil(.95*sorted.length)-1]):null,
        maxMs:intervalCount?round(maxMs):null,over50ms:slowCount}};
  }
  function recordEvent(name,time){
    if(!record?.running)return;
    record.events[name]=(record.events[name]||0)+1;
    // Continuous updates remain in the counts. Keep a limited ordered history of transitions.
    if(/(?:-progress|-frame|-drag|-move|-request)$/.test(name)||['scroll','wheel','edit-input','draft-saved'].includes(name))return;
    const previous=record.timeline.at(-1);
    if(previous?.name===name){previous.count++;previous.lastMs=Math.round(time-startedAt);return}
    if(record.timeline.length===128){record.timeline.shift();record.omittedGroups++}
    const atMs=Math.round(time-startedAt);record.timeline.push({name,atMs,lastMs:atMs,count:1});
  }
  const muted=()=>quiet||reduce?.matches||forced?.matches;
  function reset(){
    previousPaint=null;cancelAnimationFrame(frame);frame=0;lastFrame=-Infinity;lastStill=-Infinity;
    for(const item of active){clearTimeout(item.timer);item.svg.remove()}
    active.length=0;
    for(const p of contacts.values())clearTimeout(p.hold);
    contacts.clear();lastDraw.clear();
  }
  function drop(item){
    const at=active.indexOf(item);
    if(at<0)return;
    clearTimeout(item.timer);item.svg.remove();active.splice(at,1);
  }
  function draw(item,t){
    const f=studioWaveFrame(t,item.inward);
    item.svg.style.opacity=String(f.opacity);
    item.outer.setAttribute('transform','rotate('+f.twist+') scale('+f.radius+')');
    item.inner.setAttribute('transform','rotate('+(-f.twist)+') scale('+f.inner+')');
  }
  function tick(time){
    frame=0;
    if(!foreground||doc.hidden){reset();return}
    if(time-lastFrame>=30){
      lastFrame=time;
      for(const item of [...active]){
        if(item.still)continue;
        const t=(time-item.start)/item.duration;
        if(t>=1||!item.svg.isConnected)drop(item);else draw(item,t);
      }
    }
    if(active.some(item=>!item.still))frame=requestAnimationFrame(tick);
  }
  // Only names and aggregate counts are recorded. Touch locations and document contents are transient.
  function emit(name,family,anchor,options={}){
    if(!foreground||doc.hidden)return;
    const time=now(), colour=studioWaveFamilies[family];
    if(!colour)return;
    recordEvent(name,time);
    const key=options.channel||name;
    if(time-(lastDraw.get(key)??-Infinity)<(options.interval??0))return;
    let target=typeof anchor==='string'?doc.getElementById(anchor):anchor;
    const modal=doc.querySelector('dialog[open]');
    if(!Number.isFinite(options.x)&&modal&&(!target||!modal.contains(target)))target=modal;
    let x=options.x,y=options.y;
    if(!Number.isFinite(x)||!Number.isFinite(y)){
      const rect=target?.getBoundingClientRect?.();
      if(rect&&rect.width>0&&rect.height>0&&!target.closest?.('[hidden]')){
        x=rect.left+Math.min(rect.width*.5,options.edge?28:Infinity);y=rect.top+Math.min(rect.height*.5,options.edge?34:Infinity);
      }else{
        const fallback=doc.getElementById('studioPrimary')?.getBoundingClientRect();
        if(!fallback)return;
        x=fallback.left+fallback.width/2;y=fallback.top+fallback.height/2;
      }
    }
    if(x<0||y<0||x>innerWidth||y>innerHeight){
      if(Number.isFinite(options.x))return;
      const fallback=(modal||doc.getElementById('studioPrimary'))?.getBoundingClientRect();
      if(!fallback)return;
      x=Math.max(12,Math.min(innerWidth-12,fallback.left+fallback.width/2));
      y=Math.max(12,Math.min(innerHeight-12,fallback.top+Math.min(28,fallback.height/2)));
    }
    if(muted()){if(time-lastStill<280)return;lastStill=time}
    lastDraw.set(key,time);
    if(active.length>=12)drop(active[0]);
    const svg=doc.createElementNS('http://www.w3.org/2000/svg','svg');
    svg.setAttribute('class','studio-ink');svg.setAttribute('viewBox','-50 -50 100 100');
    svg.setAttribute('aria-hidden','true');svg.setAttribute('focusable','false');
    const still=!!muted(), size=still?18:options.size||84;
    svg.style.left=x+'px';svg.style.top=y+'px';svg.style.width=size+'px';
    svg.style.height=(still?size:size*(options.aspect||1))+'px';
    svg.style.transform='translate(-50%,-50%) rotate('+(options.angle||0)+'deg)';
    svg.setAttribute('preserveAspectRatio','none');
    if(still){
      svg.innerHTML='<circle cx="0" cy="0" r="35" fill="none" stroke="'+(forced?.matches?'CanvasText':colour[0])+'" stroke-width="7"/>';
    }else svg.innerHTML=studioInkMarkup('studioInk'+(++sequence),colour);
    const host=target?.closest?.('dialog[open]')||modal||doc.fullscreenElement||doc.body;
    host.append(svg);
    const item={svg,start:time,duration:options.duration||510,inward:!!options.inward,still};
    active.push(item);
    if(still){item.timer=setTimeout(()=>drop(item),170);return}
    item.outer=svg.children[1];item.inner=svg.children[2];draw(item,0);
    if(!frame)frame=requestAnimationFrame(tick);
  }
  function finish(event,cancelled){
    const p=contacts.get(event.pointerId);if(!p)return;
    clearTimeout(p.hold);contacts.delete(event.pointerId);
    emit(cancelled?'contact-cancel':'contact-release',cancelled?'cancel':'touch',p.target,
      {x:Number.isFinite(event.clientX)?event.clientX:p.x,y:Number.isFinite(event.clientY)?event.clientY:p.y,inward:cancelled,size:cancelled?62:86});
  }
  const listen=(type,fn)=>doc.addEventListener(type,fn,{capture:true,passive:true});
  listen('pointerdown',e=>{
    if(doc.hidden||!foreground||!Number.isFinite(e.clientX)||!Number.isFinite(e.clientY)||e.button>0)return;
    const p={target:e.target,x:e.clientX,y:e.clientY,startX:e.clientX,startY:e.clientY,trusted:e.isTrusted===true&&e.pointerType==='touch',last:now()};
    if(contacts.has(e.pointerId))finish(e,true);
    if(contacts.size>=10)return;
    contacts.set(e.pointerId,p);
    if(record?.running&&p.trusted){
      record.touchContacts++;record.maxConcurrentTouch=Math.max(record.maxConcurrentTouch,[...contacts.values()].filter(c=>c.trusted).length);
    }
    emit('contact-down','touch',e.target,{x:p.x,y:p.y,size:76+30*Math.max(0,Math.min(1,e.pressure||0))});
    if(contacts.size===1){
      p.hold=setTimeout(()=>emit('contact-hold','touch',p.target,{x:p.x,y:p.y,size:104,duration:700}),450);
    }else{
      for(const contact of contacts.values())clearTimeout(contact.hold);
    }
  });
  listen('pointermove',e=>{
    const p=contacts.get(e.pointerId);if(!p||!Number.isFinite(e.clientX)||!Number.isFinite(e.clientY))return;
    if(Math.hypot(e.clientX-p.startX,e.clientY-p.startY)>8)clearTimeout(p.hold);
    const dx=e.clientX-p.x,dy=e.clientY-p.y,distance=Math.hypot(dx,dy),time=now();
    if(distance<5||time-p.last<55)return;
    p.last=time;p.x=e.clientX;p.y=e.clientY;
    emit(contacts.size>1?'multi-contact-move':'contact-drag','touch',p.target,
      {x:p.x,y:p.y,angle:Math.atan2(dy,dx)*180/Math.PI,size:Math.min(95,40+distance),aspect:.53,duration:320});
  });
  listen('pointerup',e=>finish(e,false));listen('pointercancel',e=>finish(e,true));
  // Capture can transfer during a live gesture. Pointer up, cancellation and lifecycle reset end the contact.
  listen('click',e=>{
    const control=e.target.closest?.('button,input,select,summary,a,[role=button]');
    if(control&&!control.disabled)emit('command','command',control,{size:56,interval:65});
  });
  listen('input',e=>emit('edit-input','command',e.target,{size:46,interval:160,edge:true}));
  listen('change',e=>emit('value-commit','accepted',e.target,{size:58,interval:100,edge:true}));
  listen('wheel',e=>emit('wheel','touch',e.target,{x:e.clientX,y:e.clientY,size:54,interval:140}));
  listen('scroll',e=>{if(e.target?.getBoundingClientRect)emit('scroll','touch',e.target,{edge:true,size:40,interval:220})});
  function suspended(){visibility();if(doc.hidden)reset()}
  doc.addEventListener('visibilitychange',suspended);win.addEventListener?.('blur',reset);
  win.addEventListener?.('pagehide',reset);reduce?.addEventListener?.('change',reset);forced?.addEventListener?.('change',reset);
  return {emit,reset,setQuiet(value){if(quiet!==value){quiet=value;reset()}},
    cameraPaint,
    foreground(value){foreground=!!value;visibility();if(!foreground)reset()},
    startCheck(){
      startedAt=now();endedAt=null;visibleSince=visible()?startedAt:null;foregroundMs=0;previousPaint=null;paintMode='';
      sumMs=intervalCount=slowCount=maxMs=nextInterval=0;intervals=[];
      record={running:true,started:new Date().toISOString(),events:{},timeline:[],omittedGroups:0,touchContacts:0,maxConcurrentTouch:0};
    },
    stopCheck(){
      if(!record?.running)return;
      endedAt=now();if(visibleSince!==null)foregroundMs+=endedAt-visibleSince;
      visibleSince=null;previousPaint=null;record.running=false;record.finished=new Date().toISOString();
    },
    snapshot(){return {quiet:!!muted(),active:active.length,pointers:contacts.size,scheduled:!!frame,record:recording()}}};

}
if(typeof module!=='undefined'&&module.exports)module.exports={makeStudioWaves,studioWaveFrame,studioInkContour,studioInkMarkup,studioWaveFamilies};
