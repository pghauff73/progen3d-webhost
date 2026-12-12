/* Source tools preserve unknown constructs. Compilation stays with the selected runtime. */
(function (scope) {
  'use strict';
  const number = /^(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?/;
  const limit = 2 * 1024 * 1024;
  function inspect(source) {
    const tokens = [], diagnostics = [], invocations = [];
    if (source.length > limit || new TextEncoder().encode(source).length > limit)
      return { source, tokens, diagnostics: [{ message: 'Grammar exceeds 2 MiB.', start: 0, end: 0 }], invocations };
    let index = 0, line = 1;
    while (index < source.length) {
      const start = index, first = source[index], startLine = line;
      if (/\s/.test(first)) { if (first === '\n') line++; index++; continue; }
      if (first === '#' || source.startsWith('//', index)) {
        while (index < source.length && source[index] !== '\n') index++;
        continue;
      }
      let kind = 'symbol';
      if (first === '"' || first === "'") {
        kind = 'string'; index++;
        let closed = false;
        while (index < source.length) {
          const next = source[index++];
          if (next === '\\' && index < source.length) { if (source[index++] === '\n') line++; }
          else if (next === first) { closed = true; break; }
          else if (next === '\n') line++;
        }
        if (!closed) diagnostics.push({ message: 'Unterminated string.', start, end: index });
      } else if (/[A-Za-z_]/.test(first)) {
        kind = 'identifier';
        while (index < source.length && /[A-Za-z0-9_]/.test(source[index])) index++;
      } else {
        const value = source.slice(index).match(number);
        if (value) { kind = 'number'; index += value[0].length; }
        else index += source.startsWith('->', index) ? 2 : 1;
      }
      tokens.push({ kind, text: source.slice(start, index), start, end: index, line: startLine });
    }
    const stack = [], closes = new Map();
    for (let index = 0; index < tokens.length; index++) {
      const token = tokens[index];
      if (token.kind !== 'symbol') continue;
      if ('([{'.includes(token.text)) stack.push(index);
      else if (')]}'.includes(token.text)) {
        const opening = stack.at(-1);
        if (opening === undefined || '([{'.indexOf(tokens[opening].text) !== ')]}'.indexOf(token.text))
          diagnostics.push({ message: 'Unmatched closing ' + token.text, start: token.start, end: token.end });
        else { stack.pop(); closes.set(opening, token.end); }
      }
    }
    for (const opening of stack) diagnostics.push({ message: 'Unclosed ' + tokens[opening].text, start: tokens[opening].start, end: tokens[opening].end });
    for (let index = 0; index + 1 < tokens.length; index++) {
      const token = tokens[index];
      if (token.kind === 'identifier' && tokens[index + 1].text === '(' && closes.has(index + 1))
        invocations.push({ name: token.text, start: token.start, open: tokens[index+1].end, end: closes.get(index + 1), line: token.line });
    }
    return { source, tokens, diagnostics, invocations };
  }
  function argumentSpans(snapshot,call){
    const input=snapshot.tokens.filter(token=>token.start>=call.open&&token.end<call.end),words=[];
    const structural=text=>text==='->'||text.length===1&&'()[]{},;|?:'.includes(text);
    for(const token of input){const previous=words.at(-1);
      if(previous&&previous.end===token.start&&!structural(previous.text)&&!structural(token.text)&&previous.kind!=='string'&&token.kind!=='string'){
        words[words.length-1]={...previous,text:previous.text+token.text,end:token.end};
      }else words.push({...token});
    }
    const parameters=[];let index=0;
    while(index<words.length&&words[index].start<call.end-1){
      const start=index;let depth=0;
      while(index<words.length&&words[index].start<call.end-1){
        const token=words[index++];if(token.text==='(')depth++;else if(token.text===')')depth--;
        if(depth>0)continue;
        const next=words[index];if(!next||next.start>=call.end-1)break;
        if(token.end===next.start&&next.text!=='(')continue;
        if(/[+*/^&-]$/.test(token.text)||/^[+*/^-]$/.test(next.text)||/^[*/^]/.test(next.text))continue;
        if(next.text==='('&&/[A-Za-z_]\w*$/.test(token.text))continue;
        break;
      }
      if(index===start)break;
      const first=words[start],last=words[index-1];
      parameters.push({start:first.start,end:last.end,text:snapshot.source.slice(first.start,last.end)});
    }
    return parameters;
  }
  const fieldLabels={T:['X · metres','Y · metres','Z · metres'],S:['X scale','Y scale','Z scale'],D:['Secondary X scale','Secondary Y scale','Secondary Z scale'],
    A:['Angle · degrees','Axis · 0 X / 1 Y / 2 Z','Lower bound · degrees','Upper bound · degrees'],M:['Mass · kg'],P:['Density · kg/m³','Sheet thickness · metres'],
    origin:['Local X','Local Y','Local Z'],normal:['Normal X','Normal Y','Normal Z'],tangent:['Tangent X','Tangent Y','Tangent Z'],
    material:['Material name'],alpha:['Opacity argument'],texscale:['Texture scale'],id:['Identifier'],class:['Object class'],container:['Container identifier'],tolerance:['Tolerance · metres']};
  const familyNames=['All constructs','Transforms','Geometry','Materials','Objects and interfaces','Motion and physics','Lighting and electrical','Vegetation','Rules and expressions'];
  function family(name){
    if(/^(?:S|T|D|A|DS[XYZ]|DT[XYZ])$/.test(name))return 'Transforms';
    if(/^(?:Object|Interface|Connect|Position|id|class|taxonomy|container|origin|normal|tangent|region|tolerance|clearance|layer|mask)$/.test(name))return 'Objects and interfaces';
    if(/^(?:material|index|alpha|texscale|rgb|Material|Texture|palette|smoothness|reflectance|transmission|ior)$/.test(name))return 'Materials';
    if(/Light|Circuit|Controls|Switch/.test(name))return 'Lighting and electrical';
    if(/^(?:G|M|P|V|VR|Wind|AirProperties|Joint|Flex\w*|Air\w*)$/.test(name))return 'Motion and physics';
    if(/Plant|Vine|Scatter|Leaf|Petal|Branch|crown|growth|blade/.test(name))return 'Vegetation';
    if(/^(?:I|Cube[XYZ]?|Cylinder|Sphere|AxialProfile|Extrude|Sweep\w*|VariableSectionSweep|Revolve|Loft|SurfaceLoft|ShellLoft|FoldedProfile|CurveNetworkSurface|ShellOffset|MirrorShape|CurvedPanel|FormedPanel|HostedOpening|EmbossedBead|EdgeFlange|PanelCut|CompoundShape|InstanceArray|VehicleBodyShell|GeneratedMeshReference|TaperedSweep|radial|wall|segments|profile|path|section|station|cap|detail|up)$/.test(name))return 'Geometry';
    return 'Rules and expressions';
  }
  function replace(snapshot, current, start, end, value) {
    if (snapshot.source !== current) throw Error('Source changed. Refresh the tools before editing.');
    if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end < start || end > current.length)
      throw Error('Invalid source selection.');
    const updated = current.slice(0, start) + value + current.slice(end);
    if (new TextEncoder().encode(updated).length > limit) throw Error('Grammar exceeds 2 MiB.');
    return updated;
  }
  function replaceNumber(snapshot, current, token, value) {
    if (token.kind !== 'number' || !snapshot.tokens.includes(token)) throw Error('Select a numeric source token.');
    if (!/^(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(value))
      throw Error('Enter a numeric magnitude. Edit the surrounding expression to change its sign.');
    const parsed = Number(value), runtime = Math.fround(parsed);
    if (!Number.isFinite(runtime) || parsed !== 0 && runtime === 0) throw Error('Number is outside the native float range.');
    return replace(snapshot, current, token.start, token.end, value);
  }
  function radialCalls(snapshot){
    return snapshot.invocations.filter(call=>call.name==='I').map(call=>{
      const argument=argumentSpans(snapshot,call)[0];if(!argument)return null;
      const match=/^(Cylinder|Sphere)(?:\s*\(|$)/.exec(argument.text);if(!match)return null;
      const local=inspect(argument.text),root=local.invocations.find(item=>item.name===match[1]&&item.start===0),options=[];
      if(root)for(const option of argumentSpans(local,root)){
        const invocation=local.invocations.find(item=>item.start===option.start);
        if(invocation)options.push({name:invocation.name,start:argument.start+invocation.start,end:argument.start+invocation.end,text:argument.text.slice(invocation.open,invocation.end-1)});
      }
      return {call,argument,family:match[1],options,structured:!!root};
    }).filter(Boolean);
  }
  function radialOptionEdit(snapshot,current,shape,name,value){
    const permitted=['radial','wall','axial','polar','azimuth','topology','close','segments','mapping'];
    if(!permitted.includes(name))throw Error('Unknown radial option.');
    const existing=shape.options.filter(option=>option.name===name);
    if(existing.length>1)throw Error('Duplicate options require a source edit.');
    const prior=existing[0],text=value.trim();
    if(prior)return replace(snapshot,current,prior.start,prior.end,text?name+'('+text+')':'');
    if(!text)return replace(snapshot,current,shape.argument.start,shape.argument.end,shape.argument.text);
    return shape.structured?replace(snapshot,current,shape.argument.end-1,shape.argument.end-1,' '+name+'('+text+')'):
      replace(snapshot,current,shape.argument.start,shape.argument.end,shape.family+'('+name+'('+text+'))');
  }

  function mount(api) {
    const launcher = document.createElement('button');
    launcher.id = 'grammarToolsButton'; launcher.type = 'button'; launcher.textContent = '{ }';
    launcher.setAttribute('aria-label', 'Open grammar tools'); launcher.title = 'Grammar tools';
    document.getElementById('studioProject').append(launcher);
    const dialog = document.createElement('dialog'); dialog.id = 'grammarTools';
    dialog.setAttribute('aria-labelledby', 'grammarToolsTitle');
    dialog.innerHTML = `<header class="gt-head"><div><small>PAPER STUDIO 0.85</small><h2 id="grammarToolsTitle">Grammar tools</h2></div><button id="gtClose" aria-label="Close grammar tools">×</button></header>
      <nav class="gt-tabs" aria-label="Grammar tool sections"><button data-section="source">Source inspector</button><button data-section="shapes">Shape editor</button><button data-section="engineering">Engineering</button><button data-section="library">Linux library</button><button data-section="language">Language reference</button><button data-section="components">Design record</button><button data-section="runtime">Runtime status</button></nav>
      <p id="gtStatus" role="status"></p><div class="gt-filter"><input id="gtSearch" type="search" aria-label="Search grammar tools" placeholder="Search commands, rules or files"><button id="gtRefresh">Refresh</button></div>
      <label class="gt-family" id="gtFamilyLabel">Grammar family<select id="gtFamily" aria-label="Grammar family"></select></label>
      <div id="gtContent" class="gt-content"></div><footer class="gt-footer"><span>Edits update the draft. Build to evaluate them.</span><button id="gtBuild">Build draft</button></footer>`;
    document.body.append(dialog);
    const get = id => dialog.querySelector('#' + id), content = get('gtContent'), status = get('gtStatus');
    let section = 'source', snapshot, catalogue, ticket = 0, shown = 100;
    for(const name of familyNames){const option=document.createElement('option');option.value=name;option.textContent=name;get('gtFamily').append(option);}
    const search = () => get('gtSearch').value.toLowerCase().trim();
    function element(tag, text, className) {
      const node = document.createElement(tag); node.textContent = text;
      if (className) node.className = className;
      return node;
    }
    function button(text, action) {
      const node = element('button', text); node.type = 'button'; node.onclick = action; return node;
    }
    function report(error) { status.textContent = error.message || String(error); }
    function jump(start, end) { dialog.close(); document.getElementById('studioTabgrammar').click(); api.select(start, end); }
    function apply(start, end, value) {
      try { api.setSource(replace(snapshot, api.read(), start, end, value)); snapshot = inspect(api.read()); paint(); status.textContent = 'Draft updated. Build to evaluate the change.'; }
      catch (error) { report(error); }
    }
    function invocation(call) {
      const card = element('article', '', 'gt-card');
      card.append(element('h3', call.name), element('small', 'Line ' + call.line));
      const source = snapshot.source.slice(call.start, call.end);
      const details = document.createElement('details'); details.append(element('summary', 'Edit complete invocation'));
      const input = document.createElement('textarea'); input.value = source; input.spellcheck = false;
      input.setAttribute('aria-label', 'Source for ' + call.name + ' on line ' + call.line);
      details.append(input, button('Apply to draft', () => apply(call.start, call.end, input.value)));
      const form=document.createElement('details');form.append(element('summary','Edit expression fields'));
      let populated=false;
      form.ontoggle=()=>{
        if(populated||!form.open)return;populated=true;
        const parameters=argumentSpans(snapshot,call),labels=fieldLabels[call.name]||[];
        form.append(element('p','Expressions and symbolic arguments remain authored source. Build to check them.'));
        for(const [index,argument] of parameters.entries()){
          const label=element('label','', 'gt-expression');label.append(element('span',labels[index]||'Argument '+(index+1)));
          const field=document.createElement('input');field.value=argument.text;field.spellcheck=false;
          field.setAttribute('aria-label',call.name+' '+(labels[index]||'argument '+(index+1))+' at line '+call.line);
          label.append(field,button('Apply expression',()=>apply(argument.start,argument.end,field.value)));form.append(label);
        }
      };
      const literals = snapshot.tokens.filter(token => token.kind === 'number' && token.start > call.start && token.end < call.end);
      if (literals.length) {
        details.append(element('p', 'Numeric magnitudes · signs and expressions remain in the source.'));
        for (const token of literals.slice(0, 12)) {
          const row = element('label', '', 'gt-number');
          row.append(element('span', 'Line ' + token.line));
          const field = document.createElement('input'); field.value = token.text; field.inputMode = 'decimal';
          field.setAttribute('aria-label', call.name + ' numeric magnitude at source offset ' + token.start);
          row.append(field, button('Apply', () => {
            try { api.setSource(replaceNumber(snapshot, api.read(), token, field.value)); snapshot = inspect(api.read()); paint(); status.textContent = 'Numeric draft value updated. Build to evaluate.'; }
            catch (error) { report(error); }
          }));
          details.append(row);
        }
        if (literals.length > 12) details.append(element('p', 'Additional values are available in the complete invocation above.'));
      }
      card.append(element('code', source.length > 160 ? source.slice(0, 160) + '…' : source),
        button('Locate in grammar', () => jump(call.start, call.end)), form, details);
      return card;
    }
    function sourceView() {
      if (!snapshot) snapshot = inspect(api.read());
      const issues = element('div', '', 'gt-note');
      issues.append(element('strong', snapshot.diagnostics.length ? 'Source preflight findings' : 'Source structure inspected'),
        element('p', 'Lexical preflight only. Semantic, assembly and physical checks have not been evaluated here.'));
      for (const finding of snapshot.diagnostics) issues.append(button(finding.message, () => jump(finding.start, finding.end)));
      content.append(issues);
      const chosen=get('gtFamily').value;
      const all = snapshot.invocations.filter(call => (chosen==='All constructs'||family(call.name)===chosen)&&(call.name + ' ' + snapshot.source.slice(call.start, Math.min(call.end, call.start + 160))).toLowerCase().includes(search()));
      content.append(element('h3', all.length + ' invocations · ' + snapshot.tokens.filter(t => t.kind === 'number').length + ' numeric tokens'));
      if (!all.length) content.append(element('p', 'No matching invocation. The complete grammar remains editable in the Grammar tab.'));
      for (const call of all.slice(0, shown)) content.append(invocation(call));
      if (all.length > shown) content.append(button('Show 100 more', () => { shown += 100; paint(); }));
    }
    function shapeView(){
      if(!snapshot)snapshot=inspect(api.read());
      content.append(element('h3','Radial shapes'),element('p','Cylinder and Sphere fields use native normalized domains. Keep expressions as authored. Blank an option to remove it. Build to validate the draft; physical properties remain unqualified.'));
      const shapes=radialCalls(snapshot).filter(shape=>(shape.family+' '+shape.argument.text).toLowerCase().includes(search()));
      if(!shapes.length)content.append(element('p','Author I(Cylinder ...) or I(Sphere ...) in the source to edit its radial options here.'));
      for(const shape of shapes.slice(0,shown)){
        const card=element('article','','gt-card gt-radial');card.dataset.family=shape.family;
        card.append(element('h3',shape.family+' · line '+shape.call.line),element('code',shape.argument.text),button('Locate shape source',()=>jump(shape.argument.start,shape.argument.end)));
        const details=document.createElement('details');details.append(element('summary','Edit radial options'));
        for(const [name,hint] of [['radial','inner outer · 0 to 1'],['wall','normalized radial thickness; replaces radial'],[shape.family==='Sphere'?'polar':'axial',shape.family==='Sphere'?'minimum maximum · degrees 0 to 180':'minimum maximum · normalized 0 to 1'],['azimuth','start sweep · degrees'],['topology','solid / shell / surface'],['close','all / none / axial angular rim clip'],['segments',shape.family==='Sphere'?'azimuth polar · default 40 20':'circumferential axial · default 40 1'],['mapping',shape.family==='Sphere'?'triplanar / spherical':'triplanar / cylindrical']]){
          const label=element('label','','gt-expression');label.append(element('span',name+' · '+hint));
          const input=document.createElement('input');input.value=shape.options.find(option=>option.name===name)?.text||'';input.spellcheck=false;input.setAttribute('aria-label',shape.family+' '+name+' at line '+shape.call.line);
          label.append(input,button('Apply '+name,()=>{try{api.setSource(radialOptionEdit(snapshot,api.read(),shape,name,input.value));snapshot=inspect(api.read());paint();status.textContent='Shape draft updated. Build to evaluate.';}catch(error){report(error);}}));details.append(label);
        }
        card.append(details);content.append(card);
      }
    }
    async function referenceView() {
      if (!catalogue) { content.append(element('p', 'Loading the pinned Linux reference…')); return; }
      if(section==='components'){
        const scene=api.accepted?.(),current=api.acceptedCurrent?.();
        if(!scene){content.append(element('p','Build a native grammar to inspect its accepted design record.'));return;}
        content.append(element('h3',current?'Current accepted design':'Earlier accepted design'),element('p',current?'Properties below belong to the accepted build.':'The draft has changed. These properties remain attached to the earlier accepted build.'),
          element('p',(scene.parts?.length||0)+' parts · '+(scene.engine||'bundled WebAssembly')));
        const number=value=>Number.isFinite(value)?new Intl.NumberFormat(undefined,{maximumSignificantDigits:6}).format(value):'Not available';
        for(const [id,object] of Object.entries(scene.spatialObjects||{})){
          if(search()&&!(id+' '+object.class+' '+(object.taxonomy||[]).join(' ')).toLowerCase().includes(search()))continue;
          const card=element('article','', 'gt-card');card.append(element('h3',object.name||id),element('code',id),element('p',[object.class,...object.taxonomy||[]].filter(Boolean).join(' / ')));
          if(object.container)card.append(element('small','Contained by '+object.container));
          for(const [name,definition] of Object.entries(object.interfaceDefinitions||{})){
            const details=document.createElement('details');details.append(element('summary','Interface '+name+' · '+definition.type),element('p','World origin · '+definition.origin.map(number).join(', ')+' m'),
              element('p','Normal · '+definition.normal.map(number).join(', ')),element('p','Region · '+definition.region+' · tolerance '+number(definition.toleranceM)+' m'),element('p','Connection compatibility · '+definition.compatibility));card.append(details);
          }
          content.append(card);
        }
        for(const part of scene.parts||[]){
          if(search()&&![part.id,part.object,part.rule,part.type,part.material].join(' ').toLowerCase().includes(search()))continue;
          const card=element('article','', 'gt-card');card.append(element('h3',part.object||part.rule||part.type),element('code',part.id||part.type),
            element('p','Material · '+part.material+' · mass '+number(part.mass)+' kg'),element('small','Mass source · '+(part.massSource||'reported by selected engine')));
          if(Number.isFinite(part.surfaceAreaM2))card.append(element('p','Surface area · '+number(part.surfaceAreaM2)+' m²'),element('p',Number.isFinite(part.volumeM3)?'Mesh volume · '+number(part.volumeM3)+' m³':'Solid volume · unavailable for surface or open geometry'));
          if(part.shape)card.append(element('p','Shape · '+part.shape.family+' · '+part.shape.topology),element('small','Closure evidence · '+(part.shape.requestsClosedGeometry?'declared closed; physical qualification not evaluated':'surface or open geometry')));
          if(part.bounds?.minimum&&part.bounds?.maximum)card.append(element('p','Bounds · '+part.bounds.minimum.map(number).join(', ')+' → '+part.bounds.maximum.map(number).join(', ')+' m'));
          const locate=button('Locate part source',()=>{const range=api.partRange?.(part);if(range)jump(range[0],range[1]);});
          locate.disabled=!current||!api.partRange?.(part);card.append(locate);content.append(card);
        }
        content.append(element('p','Material suitability, connection fit, manufacturing tolerances and durability require their own validation evidence.'));
        return;
      }
      if (section === 'runtime') {
        content.append(element('h3', 'Compatibility target'), element('code', catalogue.commit),
          element('p', catalogue.entries.length + ' Linux sources · ' + catalogue.constructs.length + ' inventoried parser constructs'),
          element('p','WebAssembly · Linux EPG and SIC checks. Java compilation is available separately in Android.'),
          element('p','Building geometry does not establish material suitability or physical performance.'));
        content.append(button('Save compatibility report', () => api.saveReport(JSON.stringify({
          upstreamCommit: catalogue.commit, sourceCount: catalogue.entries.length,
          previewRuntime: 'WebAssembly', engineering: api.report(),
          sourcePreflight: inspect(api.read()).diagnostics, physicalValidation: 'not-evaluated'
        }, null, 2))));
        return;
      }
      if (section === 'language') {
        content.append(element('p', 'Parser-derived action and shape index. Each entry links to the exact Linux implementation. Other primitives, functions and grammar syntax remain accessible through the full source editor and library.'));
        const entries = catalogue.constructs.filter(entry => (entry.name + ' ' + entry.kind).toLowerCase().includes(search()));
        for (const entry of entries) {
          const card = element('article', '', 'gt-card');
          const link = element('a', 'Linux implementation');
          link.href = 'https://github.com/' + catalogue.repository + '/blob/' + catalogue.commit + '/' + entry.source;
          link.target = '_blank'; link.rel = 'noopener noreferrer';
          card.append(element('h3',entry.name),element('small',entry.kind),link);
          content.append(card);
        }
        return;
      }
      const entries = catalogue.entries.filter(entry => (entry.name + ' ' + entry.upstreamPath).toLowerCase().includes(search()));
      content.append(element('p', entries.length + ' sources. Open a source, then select Build draft to test it. Results cover geometry only.'));
      for (const entry of entries.slice(0, shown)) {
        const card = element('article', '', 'gt-card');
        card.append(element('h3', entry.name), element('code', entry.upstreamPath),
          element('small', (entry.webBuild || 'Untested') + ' · ' + entry.bytes.toLocaleString() + ' bytes'));
        const open = button('Open source', async () => {
          const ownTicket = ++ticket; open.disabled = true;
          try {
            const response = await fetch(entry.path);
            if (!response.ok) throw Error('Could not load this Linux source.');
            const bytes = await response.arrayBuffer();
            const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), value => value.toString(16).padStart(2, '0')).join('');
            if (hash !== entry.sha256) throw Error('Source checksum mismatch. Refresh the packaged reference.');
            if (!dialog.open || section !== 'library' || ownTicket !== ticket) return;
            if (snapshot.source !== api.read()) throw Error('The source changed. Refresh before opening a library file.');
            if (api.openSource(entry.name, new TextDecoder('utf-8', { fatal: true }).decode(bytes))) dialog.close();
          } catch (error) { report(error); }
          finally { open.disabled = false; }
        });
        card.append(open); content.append(card);
      }
      if (entries.length > shown) content.append(button('Show 100 more', () => { shown += 100; paint(); }));
    }
    function paint() {
      content.replaceChildren();
      for (const tab of dialog.querySelectorAll('[data-section]')) tab.setAttribute('aria-pressed', String(tab.dataset.section === section));
      get('gtSearch').hidden = ['runtime','engineering'].includes(section);
      get('gtFamilyLabel').hidden=section!=='source';
      if(section==='engineering') api.engineering(content, jump); else if (section === 'source') sourceView(); else if(section==='shapes')shapeView();else referenceView().catch(report);
    }
    for (const tab of dialog.querySelectorAll('[data-section]')) tab.onclick = () => {
      api.cancel(); ticket++; section = tab.dataset.section; shown = 100; get('gtSearch').value=''; status.textContent = ''; paint();
    };
    get('gtSearch').oninput = () => { shown = 100; paint(); };
    get('gtFamily').onchange=()=>{shown=100;paint();};
    get('gtRefresh').onclick = () => { api.cancel(); snapshot = inspect(api.read()); shown = 100; status.textContent = ''; paint(); };
    get('gtClose').onclick = () => dialog.close();
    get('gtBuild').onclick = () => { dialog.close(); api.build(); };
    dialog.addEventListener('close', () => { ticket++; api.cancel(); if (!document.activeElement || document.activeElement===document.body) launcher.focus(); });
    launcher.onclick = () => { api.pause(); snapshot = inspect(api.read()); shown = 100; status.textContent = ''; dialog.showModal(); paint(); };
    scope.addEventListener('paper-compiler-ready',()=>{if(dialog.open&&section==='runtime')paint();});
    fetch('modules/linux-reference/catalogue.json').then(response => {
      if (!response.ok) throw Error('Linux reference is unavailable.');
      return response.json();
    }).then(value => { catalogue = value; if (dialog.open && section !== 'engineering') paint(); }).catch(report);
  }
  const api = { inspect, argumentSpans, radialCalls, radialOptionEdit, replace, replaceNumber, family, mount };
  scope.PaperGrammarAuthoring = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window === 'undefined' ? globalThis : window);
