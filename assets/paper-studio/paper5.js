// PaperScript 5. Source spans are immutable. A fold never feeds the executor.
const Paper5=(()=>{
 const syntax='PaperScript 5 · The continued operator (.) carries forward only relevant changes from the preceding shape. R(.,.) continues its outgoing angle and axis. R(. 1) continues only the angle around Y. Use calls with commas or whitespace. Sequence(Open(grammar) Wait(300ms) Say("Ready")). On(build)(Evaluate(geometry)). Tools = Group(grammar, parameters) then Open(Tools). Use $width, $grammar.left or typed expressions in If, Move and Camera. Use Start -> PI() : .... followed by a multiline PI() -> [ body ]. PI() 3:. means PI() : ... . PIx-> PI() : ... then PIx() : ... places nine. Dots continue by outgoing transform or measured local X width when unchanged. Theta(10deg) binds theta for R(2*theta). Fold only the view. Preserve repetitions, quoted speech, exceptions and timing. Grammar replacement always needs approval.';
 const recipes={
  '5 · Editing tools':'Tools = Group(grammar, parameters)\nOpen(Tools)\nWorkspace(Gap(12px) Margin(12px) Auto(true)\n  Panel(viewer Priority(100) Grow(1))\n  Panel(grammar Priority(80))\n  Panel(parameters Priority(40) Fallback(grammar))\n)',
  '5 · Camera study':'Sequence(\n  Camera(-35, 15, 1, 600ms, smooth)\n  Camera(0, 20, 1.4, 1s, smooth)\n  Camera(45, 15, 1, 600ms, smooth)\n  Say("Yes yes yes")\n)',
  '5 · Build listener':'On(build)(\n  Evaluate(geometry)\n  If(NOT³($dirty))(\n    Say("Build complete")\n  )\n)',
  '5 · Continue angle on Y':'Start -> PI(3)\nSeed() -> [ T(2 0 0) I(Cube gold 1) ] R(30,2)\nPI(n) n: R(. 1) .',
  '5 · Continued rotation':'Start -> PI(3)\nSeed() -> [ T(2 0 0) I(Cube gold 1) ] R(30,2)\nPI(n) n: R(. ,.) .',
  '5 · Compact continuation':'PI() -> [ DSX(2 0 1) I(Cube gold 1) ]\nPI() 3:.',
  '5 · Three by three':'PIx-> PI() : ...\nPIx() : ...\n\nPI()-> [\n    DSX(2 0 1)\n    I( Cube gold 1)\n]',
  '5 · Joined gold cubes':'Start -> PI() : ....\n\nPI()-> [\n    DSX(2 0 1)\n    I( Cube gold 1)\n]',
  '5 · Linear dots':'Pi() -> Dx(0.001 1 1) I ( Cube material(mintwhiteplastic) 1 1 )\nLine() : ......',
  '5 · Continuous dots':'Theta(30deg)\nPI() : [ T(2 0 0) S(.5 .5 .5) !I(Cube material(mintwhiteplastic) 1 1) ] R(2*theta)\nPI() : ......',
  '5 · Paired folds':'Theta(15deg)\nPI() : [ T(2 0 0) S(.5 .5 .5) !I(Cube material(mintwhiteplastic) 1 1) ] R(2*theta)\nPI2() : . R(4*theta) .',
  '5 · Radial gear':'Drive = SpurGear(\n  Module(2.5mm)\n  Teeth(32)\n  Thickness(10mm)\n  Material(mintwhiteplastic)\n)',
  '5 · Independent teeth':'Drive = SpurGear(\n  Module(2.5mm)\n  Teeth(12)\n  Tooth(0deg)\n  Tooth(30deg)\n  Tooth(60deg silverbrushedmetal)\n  Tooth(120deg)\n)'
 };
 const paramPattern=/^\s*[a-z]\w*\s*\(\s*([a-z]\w*)\s*\)\s*\1\s*:/im;
 const entryPattern=/^\s*[a-z]\w*\s*->\s*[a-z]\w*\s*\(\s*\)\s*(?:\d+\s*)?:/im;
 const matches=s=>paramPattern.test(s)||entryPattern.test(s)||/^(?:\s|#[^\n]*(?:\n|$))*(?:[a-z_]\w*\s*=\s*)?[a-z_]\w*\s*\(/i.test(s);
 function read(src){
  if(src.length>20000)throw Error('Use at most 20,000 characters.');
  const re=/\s+|#[^\n]*|"(?:\\.|[^"\\])*"|\$?[A-Za-z_]\w*(?:[.:]\w+)*[²³]?|(?:\d+(?:\.\d+)?|\.\d+)(?:deg|mm|px|ms|s|f|%)?|==|!=|<=|>=|[=(),+*/<>-]/gy;
  const bad=(i,msg)=>{throw Error('Line '+src.slice(0,i).split('\n').length+' · '+msg)};
  let i=0,p=0;
  const ts=[];
  while(i<src.length){
   const t=re.exec(src)?.[0];if(!t)bad(i,'Unexpected character '+src[i]);
   if(!/^[\s#]/.test(t))ts.push({t,start:i,end:i+t.length});
   i+=t.length;
  }
  const peek=()=>ts[p]?.t,prec=new Map(Object.entries({or:1,and:2,'==':3,'!=':3,'<':3,'>':3,'<=':3,'>=':3,'+':4,'-':4,'*':5,'/':5}));
  function list(d,close){
   const a=[];
   while(peek()&&peek()!==')'){
    const node=expression(d,0);a.push(node);
    if(peek()===','){p++;if(!peek()||peek()===')')bad(node.end,'Missing argument')}
   }
   if(close&&ts[p++]?.t!==')')bad(src.length,'Expected )');
   return a;
  }
  function expression(d,min){
   if(d>24)bad(ts[p]?.start,'Expression too deep');
   const tok=ts[p++];if(!tok||/^[),=]$/.test(tok.t))bad(tok?.start??src.length,'Expected a value');
   const {start,t}=tok;let n={...tok};
   if(t==='-'||/^not$/i.test(t)&&peek()!=='('){
    const x=expression(d+1,6);n={start,end:x.end,t:t==='-'?'neg':'not',args:[x]};
   }else if(t==='('){
    const x=expression(d+1,0);if(ts[p++]?.t!==')')bad(start,'Expected )');
    n={...x,start,end:ts[p-1].end};
   }else if(peek()==='='&&/^[A-Za-z_]\w{0,39}$/.test(t)){
    p++;const x=expression(d+1,0);n={...x,start,name:t};
   }else if(peek()==='('&&/^[a-z_]/i.test(t)){
    p++;n.args=list(d+1,true);
    if(peek()==='('){p++;n.body=list(d+1,true)}
    n.end=ts[p-1].end;
   }
   while((prec.get(peek()?.toLowerCase())||0)>min){
    const op=ts[p++].t.toLowerCase(),x=expression(d+1,prec.get(op));
    n={t:op,args:[n,x],start,end:x.end};
   }
   return n;
  }
  const nodes=list(0,false);if(peek())bad(ts[p].start,'Unexpected )');
  return nodes;
 }
 const op=n=>n.t.toLowerCase();
 function require5(ok,msg){if(!ok)throw Error(msg)}
 function count(n,min,max=min){require5(n.args&&n.args.length>=min&&n.args.length<=max,'Check arguments to '+n.t)}
 const plain=n=>{require5(!n.args&&!n.name&&/^[a-z_][\w.:]*$/i.test(n.t),'Expected a name');return n.t};
 function literal(n){
  if(n.t.startsWith('"'))return JSON.parse(n.t);
  if(/^(true|false)$/.test(n.t))return n.t==='true';
  if(/^[\d.]/.test(n.t)){
   const [,val,u]=n.t.match(/^([\d.]+)(.*)$/);require5(Number.isFinite(+val),'Invalid number');
   return u==='%'?+val/100:u==='s'?+val*1000:u==='f'?Math.round(+val*1000/60):+val;
  }
  return n.t;
 }
 function gear(n){
  const fields=new Map(),teeth=[];
  for(const f of n.args){
   require5(!f.name&&!f.body,'Use gear properties only');
   if(op(f)==='tooth'){count(f,1,2);teeth.push(f);continue}
   count(f,1);require5(['module','teeth','thickness','material'].includes(op(f))&&!fields.has(op(f)),'Unknown or duplicate '+f.t);
   fields.set(op(f),f.args[0]);
  }
  function number(v,u,min,max){
   require5(v&&!v.args&&!v.name&&/^[\d.]/.test(v.t)&&v.t.replace(/^[\d.]+/,'')===u&&literal(v)>=min&&literal(v)<=max,'Expected '+min+'–'+max+u);
   return literal(v)
  }
  const z=number(fields.get('teeth'),'',6,160),m=number(fields.get('module'),'mm',.1,100);
  require5(Number.isInteger(z),'Use a whole tooth count');
  const thick=fields.has('thickness')?number(fields.get('thickness'),'mm',.1,500):4*m;
  function mat(v){
   const id=plain(v);require5(/^[a-z]\w{0,47}$/i.test(id),'Use a material identifier');return id
  }
  const finish=fields.has('material')?mat(fields.get('material')):'mintwhiteplastic';
  const angles=new Set(),r=z*m/2;
  const detail=teeth.map(f=>{
   const a=number(f.args[0],'deg',0,360);
   require5(a<360&&!angles.has(a),'Use distinct angles below 360deg');angles.add(a);
   return '[ A('+a+' 2) '+shape(f.args[1]?mat(f.args[1]):finish)+' ]';
  });
  function shape(id){return '[ T('+r+' 0 0) S('+1.6*m+' '+1.35*m+' '+thick+') !I(Cube material('+id+') 1 1) ]'}
  const report=(teeth.length?teeth.length+' independent teeth · '+z+' nominal positions · no automatic filling':z+' linked teeth · '+Number((360/z).toFixed(5))+'° spacing')+' · '+Number((2*r).toFixed(5))+' mm pitch diameter';
  const next=['# PaperScript 5 · schematic spur gear, model units in mm','# '+report,'Start ->','  Object(id('+(n.name||'Drive')+') class(Gear) taxonomy(Mechanical Transmission SpurGear))','  [','  [ A(90 0) !I(Revolve(profile(Polygon '+[r*.25,-thick/2,r-.5*m,-thick/2,r-.5*m,thick/2,r*.25,thick/2].join(' ')+') angle(0 360) segments(96) cap(all)) material('+finish+') 1 1) ]',...detail,'  '+(teeth.length?'':'Rim('+z+')'),'  ]',...(teeth.length?[]:['Rim(n) n -> [ A(360*Rim_count/n 2) '+shape(finish)+' ]'])].join('\n');
  return {next,report};
 }
 // Versions retain the previous definition even when a name is reused.
 // Keep source offsets for Fold and the editor. Resolve the entry after reading all shapes.
 function declarations(src){
  require5(src.length<=20000,'Use at most 20,000 characters.');
  const records=[];
  const invocation=paramPattern.test(src)&&/^\s*Start\s*->\s*([a-z]\w*)\s*\(\s*(\d+)\s*\)\s*(?:#[^\n]*)?$/im.exec(src);
  let used=false;
  let current,entry;
  for(const m of src.matchAll(/^[^\r\n]+/gm)){
   const line=m[0].split('#')[0];
   if(!line.trim())continue;
   if(invocation&&/^\s*Start\s*->\s*\w+\s*\(\s*\d+\s*\)\s*$/i.test(line)){
    require5(!entry,'Use a single Start entry');
    entry={name:invocation[1],dots:'.',index:m.index,end:m.index+line.length,start:m.index,invoke:true,count:invocation[2]};
    current=null;continue;
   }
   const param=/^\s*([a-z]\w*)\s*\(\s*([a-z]\w*)\s*\)\s*\2\s*:\s*(?:R\(\s*(\.|-?\d+(?:\.\d+)?)(?:\s*,\s*|\s+)(\.|[012])\s*\)\s*)?\.\s*$/i.exec(line);
   if(param){
    require5(invocation&&param[1]===invocation[1]&&!used,'Supply one count with Start -> '+param[1]+'(3)');
    const n=Number(invocation[2]);require5(n>=1&&n<=512,'Use a continuation count from 1 to 512');
    records.push({index:m.index,end:m.index+line.length,compact:n,parameter:param[1],rotate:param[3]?'('+param[3]+','+param[4]+')':''});
    current=null;used=true;continue;
   }
   const compact=/^\s*(?:([A-Za-z]\w{0,39})\s*->\s*)?([A-Za-z]\w{0,39})\s*\(\s*\)\s*(\d+)\s*:\s*\.\s*$/.exec(line);
   if(compact){
    const [,target,base,count]=compact,n=Number(count);
    require5(n>=1&&n<=512,'Use a continuation count from 1 to 512');
    const rec={index:m.index,end:m.index+line.length,compact:n};
    if(target?.toLowerCase()==='start'||(!target&&!records.some(r=>src.slice(r.index,r.end).trim().match(/^\w+/)?.[0]===base))){
     require5(!entry,'Use one Start entry');
     entry={...rec,name:base,dots:'.'.repeat(n),start:m.index+line.indexOf('.')};
    }else records.push({...rec,alias:[line,target||base,base,'.'.repeat(n)]});
    current=null;continue;
   }
   const head=/^\s*Start\s*->\s*([A-Za-z]\w{0,39})\s*\(\s*\)\s*:\s*(\.+)\s*$/i.exec(line);
   if(head){
    require5(!entry,'Use one Start entry');
    entry={name:head[1],dots:head[2],index:m.index,end:m.index+line.length,start:m.index+line.indexOf('.')};
    current=null;
   }else if(/^\s*[a-z]\w*\s*->\s*[a-z]\w*\s*\(\s*\)\s*(?:\d+\s*)?:/i.test(line)){
    const alias=/^\s*([a-z]\w{0,39})\s*->\s*([a-z]\w{0,39})\s*\(\s*\)\s*:\s*(\.+)\s*$/i.exec(line);
    require5(alias,'Use GroupName -> Shape() : ...');
    records.push({index:m.index,end:m.index+line.length,alias});
    current=null;
   }else if(/^\s*(?:[A-Za-z]\w*\s*\(\s*\)\s*(?::|->)|Theta\s*\()/i.test(line)){
    current={index:m.index,end:m.index+line.length};records.push(current);
   }else{
    require5(current,'Use Start -> Shape() : .... or a named definition');
    current.end=m.index+line.length;
   }
  }
  require5(records.length<=65,'Fold limit exceeded');
  // Bring forward only definitions needed by a named fold. A redefinition binds
  // to the previous version, never to itself.
  const ordered=[],seen=new Set(),visiting=new Set();
  function add(r){
   if(seen.has(r))return;
   require5(!visiting.has(r),'Circular fold dependency');
   visiting.add(r);
   if(r.alias){
    const candidates=records.filter(q=>q!==r&&q.name===r.alias[2]);
    const ref=candidates.filter(q=>q.index<r.index).at(-1)||candidates[0];
    require5(ref,'Define '+r.alias[2]+'() for '+r.name);
    add(ref);
   }
   visiting.delete(r);seen.add(r);ordered.push(r);
  }
  for(const r of records)r.name=src.slice(r.index,r.end).trim().match(/^\w+/)?.[0];
  records.forEach(add);
  return {entry,records:ordered};
 }
 function definitions(src){
  const versions=new Map(),lines=[],nodes=[];
  let last,total=0,theta;
  const {entry,records}=declarations(src);
  for(const m of records){
   const raw=src.slice(m.index,m.end).replace(/#[^\r\n]*/g,x=>' '.repeat(x.length)).replace(/[\r\n]/g,' ');
   const text=raw.trim();
   const angle=/^Theta\(\s*(-?\d+(?:\.\d+)?)deg\s*\)$/i.exec(text);
   if(angle){
    require5(!last&&theta===undefined&&Math.abs(+angle[1])<=3600,'Define Theta once before the shapes');
    theta=+angle[1];continue;
   }
   const rule=m.parameter?[text,m.parameter,'.'.repeat(m.compact)]:m.alias?[text,m.name,m.alias[3]]:/^([A-Za-z]\w{0,39})\s*\(\s*\)\s*(?::|->)\s*(.+)$/.exec(text);
   require5(rule,'Use one Name() : body per line');
   const [,name,body]=rule;
   require5(!/[;@"'{}]|->|\/\//.test(body)&&!/^Fold(?:V|Step|Turn)\d+$/.test(name)&&!/\bFold(?:V|Step|Turn)\d+\b/.test(body),'Use native calls and dots only');
   const start=m.index+raw.lastIndexOf(m.compact?".":body);
   let depth=0,cost=1,expanded='',cursor=0;
   const args=[];
   for(let i=0;i<body.length;i++){
    const ch=body[i];
    if(ch==='(')depth++;
    if(ch===')')depth--;
    require5(depth>=0,'Unexpected ) in '+name);
    if(depth)continue;
    const dot=ch==='.'&&!/\d/.test(body[i-1]||'')&&!/\d/.test(body[i+1]||'');
    const call=/[a-z]/i.test(ch)&&!/[\w]/.test(body[i-1]||'')&&/^([a-z]\w*)\s*\(\s*\)/i.exec(body.slice(i));
    if(!dot&&!call)continue;
    const ref=dot?(m.parameter?last:m.alias?versions.get(m.alias[2]):versions.get(name)||last):versions.get(call[1]);
    require5(ref,dot?'A dot needs a preceding rule. Define a base first.':'Unknown earlier rule '+call[1]);
    const end=i+(dot?1:call[0].length);
    args.push({start:start+i,end:start+end,t:(dot?'Continue ':'Call ')+ref.name+'() · v'+ref.version,args:[],reference:true});
    expanded+=body.slice(cursor,i)+(m.rotate?' FoldTurn'+ref.id.slice(5)+m.rotate+' ':' ')+ref.id+(dot?' FoldStep'+ref.id.slice(5):'')+' ';
    cost+=ref.cost;cursor=end;i=end-1;
   }
   require5(!depth,'Missing ) in '+name);
   total+=args.length;
   require5(nodes.length<64&&total<=512&&cost<=4096,'Fold limit exceeded · 64 definitions, 512 references, 4096 expanded rule visits');
   last={name,version:(versions.get(name)?.version||0)+1,id:'FoldV'+(nodes.length+1),cost};
   versions.set(name,last);
   const final=(expanded+body.slice(cursor)).trim().replace(/\s+/g,' ')
    .replace(/\bR\(\s*(-?(?:\d+(?:\.\d+)?\s*\*\s*)?theta|-?\d+(?:\.\d+)?(?:deg)?)\s*(?:,\s*([012]))?\s*\)/g,(_,v,axis)=>{
     if(v.includes('theta'))require5(theta!==undefined,'Define Theta(10deg) before using theta');
     const angle=v.includes('theta')?v.replace('theta',String(theta)):v.replace('deg','');
     return 'A('+angle+' '+(axis??2)+')';
    });
   const transformed=final.replace(/\bR\(\s*(\.|-?\d+(?:\.\d+)?)(?:\s*,\s*|\s+)(\.|[012])\s*\)\s*(?=FoldV(\d+)\s+FoldStep)/g,(_,a,b,id)=>'FoldTurn'+id+'('+a+','+b+') ');
   const native=transformed.replace(/\bDx\(\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)\s*\)\s*(!?I\s*\(\s*Cube\s+material\(\w+\)\s+1\s+1\s*\))/g,(_,x,y,z,instance)=>{
    require5([x,y,z].every(v=>+v>=.000001&&+v<=100000),'Use positive Dx dimensions from 0.000001 to 100000');
    return '[ T('+x+'/2 0 0) S('+x+' '+y+' '+z+') '+instance+' ] T('+x+' 0 0)';
   });
   require5(!/\bDx\s*\(/.test(native),'Use Dx(width height depth) I(Cube material(mintwhiteplastic) 1 1)');
   if(native!==transformed)lines.push('# Dx sizes a cube and advances by its width on local X');
   lines.push('# '+name+'() v'+last.version,last.id+' -> '+native);
   nodes.push({t:name,start:m.index,end:m.end,args:m.compact?[]:args,compact:m.compact,name,definition:true,version:last.version,final:final.replace(/ FoldStep\d+/g,"")});
  }
  nodes.sort((a,b)=>a.start-b.start);
  if(entry){
   const ref=versions.get(entry.name),n=entry.dots.length;
   require5(ref,'Define '+entry.name+'() for Start.');
   require5(total+n<=512&&n*ref.cost+1<=4096&&nodes.length<64,'Fold limit exceeded');
   total+=n;
   const args=entry.invoke?[]:Array.from(entry.dots,(_,i)=>({t:'Continue '+entry.name+'()',start:entry.start+i,end:entry.start+i+1,args:[],reference:true}));
   nodes.push({t:'Start',name:'Start',definition:true,version:1,args:entry.compact?[]:args,compact:entry.compact,start:entry.index,end:entry.end,final:entry.invoke?entry.name+'('+entry.count+')':entry.name+'() × '+n});
   nodes.sort((a,b)=>a.start-b.start);
   last={name:'Start',id:'FoldV'+nodes.length,cost:n*ref.cost+1};
   lines.push(last.id+' -> '+Array(n).fill(entry.invoke?ref.id:ref.id+' FoldStep'+ref.id.slice(5)).join(' '));
  }
  require5(last,'Define a base first');
  const report=last.name+'() · '+nodes.length+' definitions · '+total+' stored references · '+last.cost+' expanded rule visits';
  const template=['# PaperScript 5 · named folds','Start -> '+last.id,...lines];
  return {nodes,gear:{report,lines:template,next:lines.some(l=>/\bFoldStep\d+\b/.test(l))?src:template.join('\n')}};
 }
 // Probe a shape in its own coordinate frame. Four marker centres detect the outgoing
 // origin and axes independently of vertex deformation. Markers never reach the final mesh.
 // Store the two authored arguments. A matrix cannot distinguish 390 from 30,
 // nor can it recover the axis of a full revolution.
 function rememberTurn(line,turns){
  const definition=/^FoldV(\d+) -> (.+)$/.exec(line);
  if(!definition)return;
  const stack=[];
  let current=null;
  for(const m of definition[2].matchAll(/\[|\]|\bFoldV(\d+)\b|\bA\s*\(\s*([^\s()]+)\s+([012])\s*\)/g)){
   if(m[0]==='[')stack.push(current);
   else if(m[0]===']')current=stack.pop();
   // A new shape supersedes the previous shape, even if it wrote no turn.
   else if(m[1])current=turns.get(m[1])??null;
   else current={angle:m[2],axis:Number(m[3])};
  }
  if(current)turns.set(definition[1],current);
 }
 async function resolve(gear,build){
  const steps=new Map(),turns=new Map(),measures=[];
  const substitute=line=>line.replace(/\bFoldTurn(\d+)\(([^,]+),([.012])\)/g,(_,id,angle,axis)=>{
   const turn=turns.get(id);
   if(angle==='.'||axis==='.')require5(turn,'Continuation needs an outgoing angle or axis from this shape. Use an explicit turn.');
   const value={id,angle:angle==='.'?turn.angle:angle,axis:axis==='.'?turn.axis:Number(axis)};
   if(!measures.some(m=>m.id===id&&m.angle===value.angle&&m.axis===value.axis))measures.push(value);
   return 'A('+value.angle+' '+value.axis+')';
  }).replace(/\bFoldStep(\d+)\b/g,(_,id)=>steps.get(id)??'').replace(/ +/g,' ').trim();
  const lines=[];
  for(const line of gear.lines){
   for(const match of line.matchAll(/\bFoldStep(\d+)\b/g)){
    const id=match[1];
    if(steps.has(id))continue;
    const axes=[[0,0,0],[1,0,0],[0,1,0],[0,0,1]];
    const markers=axes.map(v=>'[ T('+v.join(' ')+') !I(Cube material(mintwhiteplastic) 1 1) ]').join(' ');
    const probe='Start -> FoldV'+id+' '+markers+'\n'+lines.slice(2).join('\n');
    const {result,buffer,error}=await build(probe);
    require5(result?.ok&&buffer,error||result?.issues?.[0]?.message||'Cannot measure this shape.');
    const parts=result.parts,tail=parts.slice(-4);
    require5(tail.length===4,'Could not measure the outgoing frame.');
    const moved=tail.some((p,i)=>p.position.some((x,j)=>Math.abs(x-axes[i][j])>1e-7));
    let step='';
    const turn=turns.get(id);

    if(!moved&&!turn&&parts.length>4){
     const vertices=new Float32Array(buffer);
     let lo=Infinity,hi=-Infinity;
     for(let i=0;i<tail[0].first*8;i+=8){
      lo=Math.min(lo,vertices[i]);hi=Math.max(hi,vertices[i]);
     }
     const width=hi-lo;
     require5(Number.isFinite(width)&&width>0,'No local X extent. Supply a direction or translation.');
     const value=width.toFixed(12).replace(/\.?0+$/,'');
     require5(+value>0,'Extent too small to advance.');
     step='T('+value+' 0 0)';
     measures.push({id,width});
    }
    steps.set(id,step);
   }
   const resolved=substitute(line);rememberTurn(resolved,turns);lines.push(resolved);
  }
  return {source:lines.join('\n'),measures};
 }
 function preflight(next){
  return new Promise((resolve,reject)=>{
   const worker=new Worker('modules/native-worker.js?v=502');
   function finish(error,data){clearTimeout(timer);worker.terminate();if(error)reject(Error(error));else resolve(data)}
   const timer=setTimeout(()=>finish('Model check timed out.'),12000);
   worker.onerror=()=>finish('Native compiler unavailable.');
   worker.onmessage=({data})=>finish(data.result?.ok&&data.buffer?.byteLength?null:data.error||data.result?.issues?.[0]?.message||'No geometry. Check the base and its arguments.',data);
   worker.postMessage({source:next,seed:73,time:0,previewFold:true});
  });
 }
 function compile(src){
  if(paramPattern.test(src)||entryPattern.test(src)||/^\s*[a-z]\w*\s*\(\s*\)\s*\d+\s*:/im.test(src)||/^\s*[a-z]\w*\s*\(\s*\)\s*(?::|->)/im.test(src))return definitions(src);
  const nodes=read(src),groups=new Map(),types=new Map();
  if(nodes.length===1&&op(nodes[0])==='spurgear'){
   require5(nodes[0].args&&!nodes[0].body,'Use SpurGear(properties)');
   return {nodes,gear:gear(nodes[0])};
  }
  for(const n of nodes)if(n.name&&op(n)==='group'){
   count(n,1,24);require5(!n.body&&!groups.has(n.name),'Invalid group '+n.name);
   groups.set(n.name,n.args.map(plain));
  }
  function expr(n){
   require5(!n.name&&!n.body,'Unexpected assignment or body in '+n.t);
   if(!n.args){
    const x=literal(n);
    n.type=types.get(x)||(/^\$(dirty|simulation.running|\w+\.(visible|occluded))$/.test(x)?'boolean':typeof x==='string'&&x.startsWith('$')?'number':typeof x);
    return x;
   }
   const k=op(n),a=n.args.map(expr);
   if(k==='neg'){count(n,1);require5(n.args[0].type==='number','Expected number');n.type='number';return typeof a[0]==='number'?-a[0]:['-',0,a[0]]}
   if(['not','not²','not³'].includes(k)){
    count(n,1);require5(n.args[0].type==='boolean','NOT needs a Boolean expression');
    n.type='boolean';n.negations=(k==='not³'?3:k==='not²'?2:1)+(n.args[0].negations||0);
    return k==='not²'?a[0]:['not',a[0]];
   }
   const bool=['and','or'].includes(k),eq=['==','!='].includes(k);
   require5(bool||eq||['+','-','/','*','>','<','>=','<=','min','max','abs','round','sin','cos','sqrt'].includes(k),'Unknown function '+n.t);
   count(n,['abs','round','sin','cos','sqrt'].includes(k)?1:2);
   require5(n.args.every(x=>x.type===(bool?'boolean':eq?n.args[0].type:'number')),'Incompatible arguments to '+k);
   n.type=bool||eq||['<','>','<=','>='].includes(k)?'boolean':'number';return [k,...a];
  }
  function options(args,panel=false){
   const out=Object.create(null);
   for(const f of args){
    const key=op(f);require5(!f.name&&!f.body,'Use layout properties');
    if(key==='panel'&&!panel){
     count(f,2,9);const id=plain(f.args[0]);out.panels??=Object.create(null);
     require5(!Object.hasOwn(out.panels,id),'Duplicate panel '+id);
     out.panels[id]=options(f.args.slice(1),true);
    }else{
     count(f,1,key==='reserve'?24:1);require5(!Object.hasOwn(out,key),'Duplicate '+key);
     out[key]=key==='reserve'?f.args.map(plain):expr(f.args[0]);
    }
   }
   return out;
  }
  let budget=160;
  function block(list){
   const rows=[];
   for(const n of list){
    const k=op(n),a=n.args;
    if(!n.name)require5(a,'Expected a call at '+n.t);
    if(n.name&&k==='group'){require5(nodes.includes(n),'Define groups at the top level');continue}
    if(n.name){
     require5(!types.has('$'+n.name)&&!groups.has(n.name),'Duplicate name '+n.name);
     if(k==='sequence'){require5(!n.body,'Use one sequence');rows.push(['define',n.name,block(a)])}
     else {const copy={...n,name:null},x=expr(copy);types.set('$'+n.name,copy.type);rows.push(['let',n.name,x])}
     continue;
    }
    if(n.body){
     require5(['on','once','after','every','debounce','throttle','when','if','while','repeat','for','define'].includes(k),'Unexpected body for '+k);
     const values=a.map(expr);
     if(['if','while','when'].includes(k))require5(a[k==='when'?1:0]?.type==='boolean','Expected a Boolean condition');
     rows.push([k,...values,block(n.body)]);continue;
    }
    if(k==='else'){
     const prev=rows.at(-1);require5(prev?.[0]==='if'&&prev.length===3,'Else must follow If');prev.push(block(a));continue;
    }
    if(k==='let'){count(n,2);const x=expr(a[1]);types.set('$'+plain(a[0]),a[1].type);rows.push(['let',a[0].t,x]);continue}
    if(k==='sequence'){count(n,1,160);rows.push(...block(a));continue}
    if(k==='together'||k==='parallel'){rows.push(['parallel',block(a)]);continue}
    if(['workspace','layout','preview'].includes(k)){rows.push([k==='workspace'?'layout':k,options(a)]);continue}
    if(k==='timeline'){
     const keys=[],opts=[];
     for(const x of a){
      if(op(x)==='key'){count(x,4);require5(!x.body&&!x.name,'Invalid key');keys.push(x.args.map(expr))}
      else opts.push(expr(x));
     }
     rows.push(['timeline',keys,...opts]);continue;
    }
    const values=a.map(expr);
    const ids=['open','close','dock','fade','resize','move'].includes(k)&&groups.get(values[0]);
    if(ids)for(const id of ids)rows.push([k,id,...values.slice(1)]);
    else rows.push([k,...values]);
    budget-=ids?.length||1;require5(budget>=0,'Limit 160 commands');
   }
   return rows;
  }
  return {nodes,rows:block(nodes)};
 }
 function label(nodes,src){
  const first=nodes[0],k=op(first),num=nodes.length;
  const title=(first.name?first.name+' · ':'')+first.t;
  if(first.definition){
   if(first.compact)return first.name+' · '+first.compact+' successive placements';
   const dots=src.slice(first.start,first.end).split('#')[0].match(/:\s*(\.+)\s*$/);
   if(first.t==='Start'&&dots&&first.final.includes('×'))return 'Start → '+first.final+' · continue from end';
   return first.t+'() · v'+first.version+' → '+(dots?dots[1].length+' successive placements · '+first.args[0].t:first.final);
  }
  if(first.reference)return first.t+' × '+num+' · in order';
  if(first.legacy)return first.t+' × '+num+' · original source';
  if(num===1){
   if(k==='spurgear')return title+' · '+gear(first).report;
   if(first.negations>1)return first.negations+' negations · '+(first.negations%2?'NOT remains':'pairs cancel');
   if(k==='group')return title+' · '+first.args.map(x=>x.t).join(', ');
   return title+' · '+(first.body?.length??first.args?.length??0)+(first.body?' steps':' items');
  }
  let out=first.t+' × '+num;
  if(k==='tooth'&&nodes.every(n=>n.args?.[0])){
   const angles=nodes.map(x=>literal(x.args[0])).sort((a,b)=>a-b);
   const steps=angles.slice(1).map((a,i)=>a-angles[i]);
   const custom=nodes.filter(x=>x.args[1]).length;
   out+=' · '+angles[0]+'° to '+angles.at(-1)+'°';
   if(steps.length>1)out+=Math.max(...steps)-Math.min(...steps)<1e-8?' · step '+Number(steps[0].toFixed(4))+'°':' · uneven spacing';
   if(custom)out+=' · '+custom+' explicit finishes';
  }else{
   const unique=new Set(nodes.map(x=>src.slice(x.start,x.end))).size;
   out+=unique>1?' · '+unique+' variants':' · identical text';
  }
  return out;
 }
 function runs(nodes){
  const result=[];
  for(const n of nodes){
   const last=result.at(-1);
   if(last&&n.args&&!n.name&&!last[0].name&&op(last[0])===op(n))last.push(n);
   else result.push([n]);
  }
  return result;
 }
 function mount(code,info,validate){
  const el=(tag,text)=>{const e=document.createElement(tag);if(text!=null)e.textContent=text;return e};
  const button=document.getElementById('psFold'),tree=document.getElementById('psTree');
  let snapshot=null;
  function reset(){
   snapshot=null;tree.hidden=true;code.hidden=false;tree.replaceChildren();
   button.textContent='Fold';button.setAttribute('aria-expanded','false');
  }
  code.addEventListener('input',reset);
  new MutationObserver(()=>{if(snapshot!==null&&code.value!==snapshot)reset()}).observe(info,{childList:true});
  button.onclick=()=>{
   if(snapshot!==null){reset();code.focus();return}
   try{
    const src=code.value,plan=validate(src);
    const nodes=plan.tree||legacy(src);
    snapshot=src;
    const focus=(a,b)=>{reset();code.focus();code.setSelectionRange(a,b);code.scrollTop=Math.max(0,(src.slice(0,a).split('\n').length-2)*19)};
    const chunk=(parent,a,b)=>{
     const s=src.slice(a,b);
     if(!s.trim())return;
     const line=el('button',s);line.className='psLeaf';line.title='Edit original source';line.onclick=()=>focus(a,b);parent.append(line);
    };
    function show(parent,items,start,end,split=false){
     let cursor=start;
     for(const group of split?items.map(n=>[n]):runs(items)){
      const n=group[0],last=group.at(-1);
      if(!n.args)continue;
      chunk(parent,cursor,n.start);
      const d=el('details'),summary=el('summary',label(group,src));
      d.append(summary);parent.append(d);
      if(group.length>1)show(d,group,n.start,last.end,true);
      else{
       const sub=[...n.args,...(n.body||[])];
       if(sub.some(x=>x.args)&&!n.negations)show(d,sub,n.start,n.end);
       else chunk(d,n.start,n.end);
      }
      cursor=last.end;
     }
     chunk(parent,cursor,end);
    }
    show(tree,nodes,0,src.length);
    code.hidden=true;tree.hidden=false;button.textContent='Source';button.setAttribute('aria-expanded','true');
    info.textContent='View only · Expand a fold or select text to edit the original.';
   }catch(e){reset();info.textContent=e.message}
  };
  return reset;
 }
 function legacy(src){
  if(!src.trim().startsWith('[')){
   return [...src.matchAll(/^[ \t]*([a-z]+).*$/gim)].map(m=>({legacy:true,t:m[1],args:[],start:m.index,end:m.index+m[0].length}));
  }
  const stack=[],nodes=[];
  for(const m of src.matchAll(/"(?:\\.|[^"\\])*"|\[|\]/g)){
   if(m[0]==='[')stack.push(m.index);
   if(m[0]===']'){
    const start=stack.pop(),end=m.index+1;
    if(stack.length===1)nodes.push({legacy:true,t:JSON.parse(src.slice(start,end))[0],args:[],start,end});
   }
  }
  return nodes;
 }
 // A production and a call are distinct. Only fold exact, balanced siblings.
 function pairs(src){
  const found=[];
  for(const m of src.matchAll(/^[^\n]+/gm)){
   const line=m[0].split('#')[0],arrow=line.indexOf('->'),base=arrow<0?0:arrow+2;
   const body=line.slice(base);
   if(/["']/.test(body))continue;
   const calls=[...body.matchAll(/\b[A-Za-z_]\w*\([^()]*\)/g)];
   for(let i=2;i<calls.length;i++){
    const [a,b,c]=calls.slice(i-2,i+1);
    if(a[0]!==c[0]||body.slice(a.index+a[0].length,b.index).trim()||body.slice(b.index+b[0].length,c.index).trim())continue;
    const offset=m.index+base;
    found.push({rule:arrow<0?'':line.slice(0,arrow).trim(),outer:a[0],middle:b[0],
     spans:[a,b,c].map(x=>[offset+x.index,offset+x.index+x[0].length])});
    if(found.length>=80)return found;
   }
  }
  return found;
 }
 function inspectGrammar(src,jump){
  const root=document.getElementById('psPairs');root.replaceChildren();
  const found=pairs(src);
  if(!found.length){root.textContent='No matching outer calls on one line. Try Pie(R,theta) R(theta,1) Pie(R,theta).';return}
  for(const p of found){
   const d=document.createElement('details'),title=document.createElement('summary');
   title.textContent=(p.rule?p.rule+' → ':'')+p.outer+' · '+p.middle+' · ↩ same call';
   d.append(title);
   p.spans.forEach(([a,b],i)=>{
    const button=document.createElement('button');
    button.textContent=(i+1)+' · '+src.slice(a,b);button.onclick=()=>jump(src,a,b);d.append(button);
   });
   root.append(d);
  }
 }
 return {resolve,preflight,pairs,inspectGrammar,compile,matches,syntax,recipes,mount,label,runs};
})();
if(typeof module!=='undefined')module.exports=Paper5;
