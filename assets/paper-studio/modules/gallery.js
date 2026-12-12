// One collection and one editor. Android stores published grammars in app-private SQLite.
function makeGrammarGallery(hooks) {
  const $ = id => document.getElementById(id);
  const title = $('grammarName'), launcher = $('galleryButton');
  const dialog = document.createElement('dialog');
  dialog.id = 'grammarGallery';
  dialog.setAttribute('aria-labelledby','galleryHeading');
  dialog.innerHTML = `<div class="gHead"><div><h2 id="galleryHeading">Grammar gallery</h2></div><button id="gClose" aria-label="Close gallery">×</button></div>
    <div class="gActions"><button id="gOpen">Open file</button><button id="gSave">Save file</button><button id="gPublish" disabled>Publish to gallery</button></div>
    <p id="gStatus" role="status"></p><div class="gFilter"><input id="gSearch" type="search" placeholder="Search grammars" aria-label="Search grammars"><select id="gScope" aria-label="Gallery collection"><option value="all">All grammars</option><option value="extended">Extended in 0.75</option><option value="mine">My grammars</option><option value="examples">Examples</option><option value="buildings">Buildings</option><option value="furniture">Furniture</option><option value="animations">Animations</option><option value="desktop">Desktop examples</option><option value="studies">Detail studies</option><option value="airflow">Airflow</option></select></div>
    <div class="gCategoryBar"><label for="gCategory">Category</label><select id="gCategory"></select><output id="gCount" aria-live="polite"></output></div>
    <div class="gEditionBar"><label for="gEdition">Open edition</label><select id="gEdition"><option value="reviewed">Reviewed grammar</option><option value="variation">Tested variation</option><option value="original">Original source</option></select><label for="gSort">Sort within category</label><select id="gSort"><option value="name">Name</option><option value="high">Highest score</option><option value="low">Lowest score</option></select></div>
    <details class="gQualityGuide"><summary>How scores work</summary><p>Reviewed editions earn up to 25 points for runtime checks, 20 for mesh checks, 20 for editable controls, 20 for how much of the original design they represent and 15 for design tests.</p></details>
    <div class="gGrid" id="gCards"></div>
    <details class="gPublishGroup"><summary>Publishing category</summary><label for="gPublishCategory">Save this grammar in</label><select id="gPublishCategory"></select></details>`;
  document.body.append(dialog);
  const {entries:builtin,families,categories}=window.progenGalleryCatalog;
  const unfiled='Uncategorised',groups=[...categories,unfiled];
  const collator=new Intl.Collator(undefined,{numeric:true,sensitivity:'base'});
  const knownCategory=value=>groups.includes(value)?value:unfiled;
  function option(value,label){
    const element=document.createElement('option');element.value=value;element.textContent=label;return element;
  }
  $('gCategory').append(option('all','All categories'),...groups.map(group=>option(group,group)));
  $('gPublishCategory').append(...groups.map(group=>option(group,group)));
  $('gPublishCategory').value=unfiled;
  const normal=value=>String(value||'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[_-]+/g,' ').toLocaleLowerCase();
  const builtSearch=new Map();
  const engines={workshop:'Workshop',native:'Native',vehicle:'Vehicle',building:'Building'};
  const byId=new Map(builtin.map(card=>[card.id,card]));
  const bridge = window.GalleryFiles;
  let dbPromise, mine=[], record=null, receipt=null, saving=false, loadTicket=0;
  const uuid = () => 'user-'+crypto.randomUUID();
  function database() {
    if (!dbPromise) dbPromise=new Promise((resolve,reject)=>{
      const req=indexedDB.open('progen3d.grammar.gallery',1);
      req.onupgradeneeded=()=>req.result.createObjectStore('cards',{keyPath:'id'});
      req.onsuccess=()=>resolve(req.result);
      req.onerror=()=>{dbPromise=null;reject(req.error)};
    });
    return dbPromise;
  }
  async function query(id) {
    if(bridge){
      const result=JSON.parse(id?bridge.get(id):bridge.list());
      if(result?.error)throw Error(result.error);
      return result;
    }
    const db=await database();
    return new Promise((resolve,reject)=>{
      const store=db.transaction('cards').objectStore('cards'),req=id?store.get(id):store.getAll();
      req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
    });
  }
  async function put(card) {
    if(bridge){
      const result=JSON.parse(bridge.publish(JSON.stringify(card)));
      if(result.error)throw Error(result.error);
      return;
    }
    const db=await database();
    return new Promise((resolve,reject)=>{
      const tx=db.transaction('cards','readwrite'),store=tx.objectStore('cards'),read=store.get(card.id);
      let conflict=false;
      read.onsuccess=()=>{
        if((read.result?.version||0)+1!==card.version){conflict=true;tx.abort();return}
        store.put(card);
      };
      tx.oncomplete=resolve;
      tx.onabort=()=>reject(Error(conflict?'This entry was updated elsewhere. Reopen it from the gallery.':'Gallery storage could not complete the write.'));
      tx.onerror=()=>{};
    });
  }
  function buildKey(){
    // Cover capture reads exposure and lighting at publication time.
    const {galleryLighting,galleryOutput,...draft}=hooks.read();
    return JSON.stringify(draft);
  }
  function matches(){
    return receipt && receipt.key===buildKey();
  }
  function update(){
    $('gPublish').disabled=saving||!title.value.trim()||!matches();
  }
  function message(text,phase='idle'){$('gStatus').textContent=text;$('gStatus').dataset.phase=phase}
  function adopt(entry){
    const group=knownCategory(entry?.category||byId.get(entry?.id)?.category);
    $('gPublishCategory').value=group;
    record=entry?.id?.startsWith('user-')?{id:entry.id,version:entry.version,category:group}:null;
    title.value=entry?.name??'Untitled grammar';
    hooks.changed?.(title.value,record);
    update();
  }
  function invalidate(){receipt=null;update()}
  function ready(capture){receipt={key:buildKey(),capture};update()}
  function searchable(card){
    const family=card.furniture&&families[card.furniture.family];
    return normal([card.name,knownCategory(card.category),card.id,engines[card.mode],card.desktopPath,card.collection,
      card.origin,card.review?.kind,card.review?.edit?.label,card.inventoryId,card.reuseKind,card.desktopPath?'desktop':'',card.walkthrough?'house building walkthrough':'',
      (card.motion||card.timeDependent)?'animation time dependent':'',card.sourceOnly?'source only':'',card.collection==='residences'?'house residence building':'',
      card.collection==='detail-studies'?'detail study':'',family?.title,family?.forms?.[card.furniture?.form],
      ...(card.furniture?.aliases||[]),...(card.furniture?.uses||[]),...(card.aliases||[]),...(card.refs||[])].join(' '));
  }
  function inScope(card,scope){
    const personal=card.id.startsWith('user-');
    switch(scope){
      case 'extended':return card.quality?.extended===true;
      case 'mine':return personal;
      case 'examples':return !personal;
      case 'buildings':return card.category==='Architecture and interiors'||['residences','buildings'].includes(card.collection);
      case 'furniture':return card.category==='Furniture'||!!card.furniture;
      case 'animations':return !!(card.motion||card.timeDependent);
      case 'desktop':return !!card.desktopPath;
      case 'studies':return card.collection==='detail-studies';
      case 'airflow':return card.collection==='airflow';
      default:return true;
    }
  }
  function tile(c,index){
    const b=document.createElement('button'),name=document.createElement('strong'),meta=document.createElement('small');
    b.className='gCard';b.dataset.id=c.id;b.type='button';name.textContent=c.name;
    const personal=c.id.startsWith('user-');
    const label=c.furniture?families[c.furniture.family].title:c.reuseKind?'Reusable '+c.reuseKind:
      c.walkthrough?'Camera walkthrough':c.motion?(c.motion.loop?'Loop':'Preview')+' · '+c.motion.duration+' s':
      c.timeDependent?'Time-dependent':personal?'My grammar':c.variantOf?'Furniture pose':c.desktopPath?'Desktop example':engines[c.mode]||'Grammar';
    const edition=$('gEdition').value;
    const diagnostic=edition==='original'&&c.review?c.review.originalDiagnostic:c.sourceOnly;
    if(diagnostic){
      meta.textContent='Source only · '+(/memory|allocat/i.test(diagnostic)?'memory limit':/mesh limits/i.test(diagnostic)?'mesh limit':'build diagnostic');
      b.classList.add('gSourceOnly');b.title=diagnostic;
    }else{
      const thumb=document.createElement('span'),im=document.createElement('img');thumb.className='gThumb';
      im.alt='';im.loading=index<6?'eager':'lazy';im.width=320;im.height=320;if(c.image)im.src=edition==='variation'&&c.review?'modules/gallery-variations/'+c.id+'.webp':c.image;
      thumb.append(im);b.append(thumb);
      meta.textContent=edition==='variation'&&c.review?c.review.edit.label:edition!=='original'&&c.review?.originalDiagnostic?c.review.kind:label;
      if(c.review)b.title=edition==='variation'?c.review.edit.label:c.review.note;
    }
    if(c.quality)meta.textContent+=' · Reviewed '+c.quality.score+'/100';
    if(c.edition)meta.textContent+=' · '+c.edition;
    b.append(name,meta);b.onclick=()=>choose(c.id);return b;
  }
  function paint(){
    const terms=normal($('gSearch').value).trim().split(/\s+/).filter(Boolean);
    const scope=$('gScope').value||'all',category=$('gCategory').value||'all',grid=$('gCards');
    const buckets=new Map();let total=0,drawn=0;
    for(const c of [...mine,...builtin]){
      const group=knownCategory(c.category);
      if((category!=='all'&&group!==category)||!inScope(c,scope))continue;
      if(terms.length){
        const key=byId.has(c.id)?(builtSearch.get(c.id)||searchable(c)):searchable(c);
        if(byId.has(c.id))builtSearch.set(c.id,key);
        if(!terms.every(term=>key.includes(term)))continue;
      }
      if(!buckets.has(group))buckets.set(group,[]);buckets.get(group).push(c);total++;
    }
    $('gEdition').disabled=scope==='mine';
    const result=document.createDocumentFragment();
    for(const group of groups){
      const cards=buckets.get(group);if(!cards)continue;
      const order=$('gSort').value;
      cards.sort((a,b)=>{
        if(order==='high'||order==='low'){
          if(!!a.quality!==!!b.quality)return a.quality?-1:1;
          const delta=(a.quality?.score||0)-(b.quality?.score||0);
          if(delta)return order==='high'?-delta:delta;
        }
        return collator.compare(a.name,b.name)||collator.compare(a.id,b.id);
      });
      const section=document.createElement('section'),header=document.createElement('div'),heading=document.createElement('h3');
      const count=document.createElement('span'),tiles=document.createElement('div');
      section.className='gSection';header.className='gSectionHead';tiles.className='gTiles';
      heading.textContent=group;section.setAttribute('aria-label',group);count.className='gSectionCount';count.textContent=String(cards.length);
      header.append(heading,count);section.append(header,tiles);
      const limit=(category==='all'&&scope==='all'&&!terms.length)?6:cards.length;
      for(const c of cards.slice(0,limit))tiles.append(tile(c,drawn++));
      if(cards.length>limit){
        const all=document.createElement('button');all.type='button';all.className='gBrowse';all.textContent='View all '+cards.length;
        all.setAttribute('aria-label','View all '+cards.length+' in '+group);
        all.onclick=()=>{$('gCategory').value=group;paint();grid.scrollTop=0;$('gCategory').focus()};header.append(all);
      }
      result.append(section);
    }
    $('gCount').textContent=total+' '+(total===1?'grammar':'grammars')+' · '+buckets.size+' '+(buckets.size===1?'category':'categories');
    if(!total){
      const empty=document.createElement('p');empty.className='gEmpty';
      empty.textContent=scope==='mine'&&!mine.length?'Your published grammars will appear here.':'No grammars match these filters.';
      result.append(empty);
    }
    grid.replaceChildren(result);
  }
  async function refresh(){
    mine=(await query()).sort((a,b)=>b.updated-a.updated||a.name.localeCompare(b.name));
    paint();
  }
  function close(){if(!dialog.open)return false;dialog.close();launcher.focus({preventScroll:true});return true}
  dialog.addEventListener('close',()=>hooks.event?.('close','command'));
  async function show(){
    if(!dialog.open){
      (document.fullscreenElement||document.body).append(dialog);
      dialog.showModal();hooks.event?.('open','command');$('gClose').focus({preventScroll:true});
    }
    message(!title.value.trim()?'Enter a grammar name before publishing.':matches()?'Ready to publish on this device.':'Build the current draft successfully to publish.');
    paint();update();
    try{await refresh()}catch(e){message(e.message)}
  }
  async function choose(id, direct=false){
    const ticket=++loadTicket;hooks.event?.('load-start','document');
    try{
      const c=byId.get(id)||await query(id);
      if(!c)throw Error('This gallery entry is unavailable.');
      if(ticket!==loadTicket)return;
      const loaded=await hooks.load(c,()=>ticket===loadTicket&&(direct||!hooks.leave||hooks.leave()),0,byId.has(id)?$('gEdition').value:'original');
      if(ticket===loadTicket){hooks.event?.(loaded?'load-accepted':'load-cancel',loaded?'accepted':'cancel');if(loaded)close();}
    }catch(e){if(ticket!==loadTicket)return;if(!dialog.open)await show();hooks.event?.('load-failed','failure');message(e.message)}
  }
  function builtCover(cutout=false){
    if(!matches())throw Error('Build the current draft before capturing its cover.');
    return receipt.capture(cutout);
  }
  async function publish(){
    if(saving||!title.value.trim()||!matches())return;
    const previous=receipt,identity=record,name=title.value.trim();
    saving=true;hooks.event?.('publish-start','document');update();message('Saving to this device…','working');
    try{
      const image=previous.capture(true);
      if(!image?.startsWith('data:image/'))throw Error('A model image could not be rendered. Build again.');
      const card={...hooks.read(),id:identity?.id||uuid(),version:(identity?.version||0)+1,
        name,image,category:knownCategory($('gPublishCategory').value),updated:Date.now()};
      await put(card);hooks.event?.('published','accepted');
      if(receipt===previous&&record===identity){record={id:card.id,version:card.version,category:card.category};hooks.changed?.(title.value,record);hooks.published?.(card)}
      $('gScope').value='mine';$('gCategory').value='all';$('gSearch').value='';
      try{await refresh()}catch{
        message('Published “'+name+'” on this device. Reopen the gallery to refresh the list.','saved');
        return;
      }
      message('Published “'+name+'” on this device.','saved');
    }catch(e){hooks.event?.('publish-failed','failure');message(e.message||'Could not publish. Check available storage.','error')}
    finally{saving=false;update()}
  }
  launcher.onclick=show;$('gClose').onclick=close;
  $('gSearch').oninput=$('gSort').onchange=$('gEdition').onchange=$('gScope').onchange=$('gCategory').onchange=()=>{paint();$('gCards').scrollTop=0};$('gPublish').onclick=publish;
  $('gOpen').onclick=()=>{close();hooks.open()};$('gSave').onclick=()=>{close();hooks.save()};
  dialog.addEventListener('click',e=>{if(e.target===dialog){const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)close()}});
  title.oninput=()=>{hooks.changed?.(title.value,record);update()};
  title.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();title.blur()}};
  const g={adopt,invalidate,ready,choose,close,show,builtCover,identity:()=>record,
    startup:()=>new URLSearchParams(location.search).get('gallery')||bridge?.initialId()||'',
    filename:()=>((title.value.trim()||'ProGen3D').replace(/\.(p3d|grammar|txt|toml)$/i,'').replace(/[\\/:*?"<>|\x00-\x1f]/g,'_').slice(0,90)||'ProGen3D')+'.p3d'};
  window.grammarGallery=g;
  return g;
}
