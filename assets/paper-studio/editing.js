// Use the existing Studio history and source events for every programmatic edit.
(() => {
  const writable=!source.readOnly&&(!siteMode||siteMode==='editor');
  const bar=document.createElement('div');
  bar.className='editbar';
  bar.innerHTML=`<div>
    <select id="editRules" aria-label="Jump to rule"></select>
    <input id="editLine" aria-label="Go to line" placeholder="Line" type="number" min="1">
    <button id="editGo">Go</button>
    ${writable?'<button id="editMore" aria-expanded="false" aria-controls="editCommands">Edit ▾</button>':''}
  </div>`;
  $('studioEditorHost').prepend(bar);
  const rules=$('editRules'),line=$('editLine');
  function reveal(start,end=start){
    editor.reveal([start,end]);source.focus({preventScroll:true});
  }
  let indexed=null;
  function index(){
    const text=source.value;
    if(indexed===text)return;
    indexed=text;
    const entries=[new Option('Jump to rule','')];
    let offset=0,n=0;
    for(const row of text.split('\n')){
      n++;
      const hit=/^\s*([A-Za-z_]\w*)\s*(?:\([^)]*\)\s*)?(?:--?>|=>)/.exec(row);
      if(hit)entries.push(new Option(n+' · '+hit[1],offset+row.indexOf(hit[1])));
      offset+=row.length+1;
    }
    line.max=n;
    rules.replaceChildren(...entries);
  }
  const observer=new MutationObserver(()=>{if(!$('studioEditorHost').hidden)index();});
  observer.observe($('studioEditorHost'),{attributeFilter:['hidden']});
  rules.onfocus=index;rules.onpointerdown=index;
  index();
  rules.onchange=()=>{
    if(rules.value==='')return;
    const at=Number(rules.value);rules.selectedIndex=0;
    reveal(at,at+(/^\w+/.exec(source.value.slice(at))?.[0].length||0));
  };
  $('editGo').onclick=()=>{
    index();
    if(!line.value||!line.reportValidity())return;
    const rows=source.value.split('\n');
    const start=rows.slice(0,Number(line.value)-1).reduce((n,row)=>n+row.length+1,0);
    reveal(start,start+rows[+line.value-1].length);
  };
  line.onkeydown=e=>{if(e.key==='Enter')$('editGo').click();};
  if(!writable)return;
  const commands=document.createElement('div');
  commands.id='editCommands';commands.hidden=true;
  commands.innerHTML=`<button id="editComment" title="Ctrl + /"># Comment</button>
    <button id="editDuplicate" title="Ctrl + Shift + D">Duplicate</button>
    <button id="editIn">Indent</button><button id="editOut">Outdent</button>
    <button id="editWrap">[ Wrap ]</button>
    <button id="editSuggest" title="Ctrl + Space">Complete</button><button id="editCheck">Check pairs</button>
    <button id="editUndo">Undo</button><button id="editRedo">Redo</button>
    <div style="display:flex;width:100%;gap:4px">
      <input id="editFind" aria-label="Find exact text" placeholder="Exact text">
      <input id="editReplace" aria-label="Replacement" placeholder="Replace with">
    </div>
    <button id="editNext">Next</button><button id="editOne">Replace</button><button id="editAll">Replace all</button>
    <output id="editStatus" aria-live="polite"></output>`;
  bar.append(commands);
  const status=$('editStatus'),find=$('editFind'),replacement=$('editReplace');
  $('editMore').onclick=()=>{
    commands.hidden=!commands.hidden;
    $('editMore').setAttribute('aria-expanded',String(!commands.hidden));
  };
  function change(start,end,insert){
    const text=source.value.slice(0,start)+insert+source.value.slice(end);
    if(encoder.encode(text).length>maximumSourceBytes){status.textContent='Edit exceeds 2 MiB';return;}
    studioUI.sourceChange(text,false);
    reveal(start,start+insert.length);
    index();
  }
  function rows(action){
    const text=source.value,a=source.selectionStart,b=source.selectionEnd;
    const start=text.slice(0,a).lastIndexOf('\n')+1;
    const next=text.indexOf('\n',b>a&&text[b-1]==='\n'?b-1:b),end=next<0?text.length:next;
    const block=text.slice(start,end);
    if(action==='Duplicate'){change(end,end,'\n'+block);reveal(end+1,end+1+block.length);return;}
    if(action==='Wrap'){change(a,b,'[ '+text.slice(a,b)+' ]');return;}
    const lines=block.split('\n'),uncomment=lines.every(row=>!row.trim()||/^\s*#/.test(row));
    change(start,end,lines.map(row=>{
      if(action==='In')return '  '+row;
      if(action==='Out')return row.replace(/^(?: {1,2}|\t)/,'');
      return uncomment?row.replace(/^(\s*)# ?/,''):row.replace(/^(\s*)/,'$1# ');
    }).join('\n'));
  }
  for(const action of ['Comment','Duplicate','Wrap','In','Out'])$('edit'+action).onclick=()=>rows(action);
  for(const action of ['Undo','Redo'])$('edit'+action).onclick=()=>$('studio'+action).click();
  function count(){
    let n=0,pos=0;
    const q=find.value,text=source.value;
    if(q)while((pos=text.indexOf(q,pos))!==-1){n++;pos+=q.length;}
    status.textContent=n+' match'+(n===1?'':'es');
    return n;
  }
  find.oninput=count;
  source.addEventListener('input',()=>{if(!commands.hidden)count();});
  function next(){
    if(!count())return;
    const q=find.value,text=source.value;
    let at=text.indexOf(q,source.selectionEnd);
    if(at<0)at=text.indexOf(q);
    reveal(at,at+q.length);
  }
  find.onkeydown=e=>{if(e.key==='Enter')next();};
  $('editNext').onclick=next;
  $('editOne').onclick=()=>{
    const a=source.selectionStart,b=source.selectionEnd;
    if(find.value&&source.value.slice(a,b)===find.value)change(a,b,replacement.value);
    next();
  };
  $('editAll').onclick=()=>{
    const n=count();
    if(!n)return;
    if(source.value.length+n*(replacement.value.length-find.value.length)>maximumSourceBytes){
      status.textContent='Edit exceeds 2 MiB';return;
    }
    const at=source.value.indexOf(find.value);
    change(0,source.value.length,source.value.replaceAll(find.value,()=>replacement.value));
    reveal(at,at+replacement.value.length);
  };
  const choices=document.createElement('select');
  choices.id='editChoices';
  choices.setAttribute('aria-label','Completion choices');
  choices.hidden=true;
  bar.append(choices);
  let completion;
  function suggest(){
    index();
    const text=source.value,end=source.selectionEnd;
    const prefix=source.selectionStart===end?text.slice(0,end).match(/[A-Za-z_]\w*$/)?.[0]||'':'';
    const options=new Set(['I(Cube)','I(CubeX)','I(CubeY)','T(0 1 0)','S(1 1 1)','R(90 1)','[ T(0 1 0) I(Cube) ]']);
    for(const entry of Array.from(rules.options).slice(1))options.add(entry.textContent.split(' · ')[1]);
    const matching=Array.from(options).filter(x=>x.toLowerCase().startsWith(prefix.toLowerCase()));
    completion={text,start:source.selectionStart-prefix.length,end};
    choices.replaceChildren(...(matching.length?matching:Array.from(options)).map(x=>new Option(x,x)));
    choices.hidden=false;
    choices.size=Math.min(6,choices.length);
    choices.selectedIndex=0;
    choices.focus();
    choices.scrollIntoView({block:'nearest'});
  }
  function accept(){
    if(choices.hidden||completion.text!==source.value)return;
    choices.hidden=true;
    change(completion.start,completion.end,choices.value);
    reveal(completion.start+choices.value.length);
  }
  choices.onkeydown=e=>{
    if(e.key==='Enter'||e.key==='Tab'){e.preventDefault();accept();}
    if(e.key==='Escape'){e.preventDefault();choices.hidden=true;source.focus();}
  };
  choices.onclick=e=>{if(e.target.tagName==='OPTION')accept();};
  choices.onblur=()=>{choices.hidden=true;};
  $('editSuggest').onclick=suggest;
  $('editCheck').onclick=()=>{
    const issues=PaperGrammarAuthoring.inspect(source.value).diagnostics;
    if(!issues.length){status.textContent='Balanced brackets and quotes';return;}
    const issue=issues.find(x=>x.start>=source.selectionEnd)||issues[0];
    status.textContent=(issues.indexOf(issue)+1)+' / '+issues.length+' · '+issue.message;
    reveal(issue.start,issue.end);
  };
  source.addEventListener('keydown',e=>{
    if(!(e.ctrlKey||e.metaKey)||e.isComposing)return;
    const key=e.key.toLowerCase();
    if(!['/','h','g',' '].includes(key)&&!(key==='d'&&e.shiftKey))return;
    e.stopImmediatePropagation();e.preventDefault();
    if(key===' ')suggest();
    else if(key==='g'){line.focus();line.select();}
    else if(key==='h'){
      if(commands.hidden)$('editMore').click();
      find.value=source.value.slice(source.selectionStart,source.selectionEnd).split('\n')[0];
      count();find.focus();find.select();
    }else rows(key==='/'?'Comment':'Duplicate');
  },true);
})();

// Keep Build within reach without covering a line of code or a replace field.
(() => {
  if(source.readOnly||siteMode&&siteMode!=='editor')return;
  const narrow=matchMedia('(max-width:759px) and (orientation:portrait)');
  const primary=$('studioPrimary'),floating=$('studioFloating'),shell=$('studioShell');
  function dock(){
    const compact=narrow.matches&&shell.dataset.tab==='grammar';
    if(compact&&primary.parentElement===floating)$('materialsLab').before(primary);
    if(!compact&&primary.parentElement!==floating)floating.append(primary);
  }
  new MutationObserver(dock).observe(shell,{attributeFilter:['data-tab']});
  narrow.addEventListener('change',dock);dock();
})();
