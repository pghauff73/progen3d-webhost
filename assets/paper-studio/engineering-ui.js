// The public gallery never mounts the authoring or engineering actions.
(() => {
  if (siteMode && siteMode !== 'editor') return;
  let task, lastBuild, report, reportModel;
  const current = () => !studioRead().dirty && !job && activeModel?.native;
  function cancel() {
    if (!task) return;
    clearTimeout(task.timer);
    task.worker.terminate();
    task = null;
  }
  function download(name, text) {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([text], {type:name.endsWith('.csv')?'text/csv':'application/json'}));
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }
  function pause() {
    pauseGrammar();
    studioSimulation.pause();
  }
  function engineering(content, jump) {
    function append(tag, text, parent=content) {
      const node = document.createElement(tag);
      node.textContent = text;
      parent.append(node);
      return node;
    }
    function action(text, handler, parent=content) {
      const button = append('button', text, parent);
      button.type = 'button';
      button.onclick = handler;
      return button;
    }
    const text = source.value;
    const model = current();
    const locate = nativeSourceSpans(text);
    const title = append('h3','Linux engineering checks');
    append('p', model ? model.parts.length+(model.parts.length===1?' part':' parts')+' · grammar '+activeTime+' s · physics '+(model.physicsTime??0)+' s' :
      'Build a native scene for solid checks. Literal energy declarations can be checked before a build.');
    function finding(row, parent) {
      const range = row.range || (row.span?.[0]>=0 ? locate(row.span) : null);
      const label = (row.level ? row.level+' · ' : '')+row.message;
      if (!range) return append('p', label, parent);
      const line = text.slice(0,range[0]).split('\n').length;
      action('Line '+line+' · '+label, () => jump(...range), parent);
    }
    if (lastBuild?.text===text && lastBuild.error) {
      append('p',lastBuild.error);
      lastBuild.diagnostics.slice(0,12).forEach(row => finding(row,content));
    }
    append('small','EPG checks literal catalog ports and power paths. SIC checks triangulated meshes and planar contact. Results are experimental.');
    const controls = append('div','');
    controls.className='gt-actions';
    const result = append('div','');
    result.setAttribute('role','status');
    function run(script, message, accept) {
      cancel();
      if (source.value!==text || model!==current()) {
        result.textContent='The draft or pose changed. Refresh this panel.';
        return;
      }
      result.replaceChildren();
      const worker = new Worker('modules/'+script+'.js');
      const stop = error => { cancel(); result.textContent=error; };
      task={worker, timer:setTimeout(()=>stop('Analysis timed out. Try a shorter run or smaller model.'),30000)};
      worker.onerror = event => stop(event.message || 'Worker failed');
      worker.onmessage = ({data}) => {
        if (task?.worker!==worker) return;
        if (source.value!==text || model!==current()) return stop('Draft changed. Refresh this panel.');
        if (data.error) return stop(data.error);
        if (data.progress) { result.textContent=data.progress; return; }
        cancel();
        result.replaceChildren();
        accept(data);
        studioUI.wave('checks-complete','accepted',title);
      };
      result.textContent='Checking…';
      worker.postMessage(message);
    }
    action('Check design', () => {
      const oversized = model && (model.floats > 3600000 || model.parts.length>1500);
      run('engineering-worker', {source:text,parts:oversized?[]:model?.parts||[],
        buffer:oversized?null:activeModel?.items[0]?.mesh?.buffer}, data => {
        reportModel = activeModel;
        report = {...data,source:text,solidCheck:!model?'no native scene':oversized?'over budget':'evaluated'};
        append('p',data.components+' energy components · '+data.solids+' closed solids · '+
          data.contacts.length+' contacts · '+data.findings.length+' findings', result);
        if (oversized) append('p','Solid checks skipped above 150,000 triangles or 1,500 parts.',result);
        for (const item of data.contacts.slice(0,8))
          append('p','Parts '+item.a+' and '+item.b+' · '+(item.ratio*100).toFixed(2)+'% contact',result);
        data.findings.slice(0,40).forEach(row=>finding(row,result));
        action('Save full analysis',()=>download('engineering.json',JSON.stringify(report,null,2)),result);
      });
    },controls);
    action('Stop',()=>{cancel();result.textContent='Stopped';},controls);
    const formulas=append('details','');
    append('summary','SI engineering calculator',formulas);
    append('small','Independent equations from Linux EPG v1. Enter SI values. These calculations do not change the model.',formulas);
    const select=append('select','',formulas);
    select.setAttribute('aria-label','Engineering equation');
    engineeringModels.forEach(([name],i)=>{append('option',name,select).value=i;});
    const fields=append('div','',formulas);
    select.onchange=()=>{
      fields.replaceChildren();
      const index=select.selectedIndex;
      const [,unit,labels]=engineeringModels[index];
      const inputs=labels.map(label=>{
        const field=append('input','',append('label',label+' ',fields));
        Object.assign(field,{type:'number',step:'any',required:true});
        return field;
      });
      const output=append('output','',fields);
      fields.oninput=()=>{
        try {
          const value=evaluateEngineeringModel(index,inputs.map(input=>input.valueAsNumber));
          output.textContent=Number(value.toPrecision(9))+' '+unit;
        } catch (error) { output.textContent=error.message; }
      };
    };
    select.onchange();
    if (!model) return;
    append('h3','Simulation trace');
    append('small','21 evenly spaced samples from zero. Each run uses the current seed and switches. Geometry positions use model units.');
    const mode = append('select','');
    mode.setAttribute('aria-label','Trace mode');
    for (const [key,label] of [['physics','Physics replay'],['grammar','Grammar time']])
      append('option',label,mode).value=key;
    if (model.usesTime) mode.value='grammar';
    const label=append('label',' Duration (s) ');
    const seconds=append('input','',label);
    Object.assign(seconds,{type:'number',min:0.01,max:60,step:'any',value:1});
    const buttons=append('div','');
    buttons.className='gt-actions';
    action('Sample motion',()=>{
      if (!seconds.reportValidity() || !seconds.value) return;
      const options=desktopInspector.options(text);
      run('trace-worker',{source:text,seed:activeSeed,time:activeTime,options,
        duration:seconds.valueAsNumber,mode:mode.value},data=>{
        append('p',data.summary,result);
        action('Download trace CSV',()=>download('simulation.csv',data.csv),result);
      });
    },buttons);
    action('Open Simulate',()=>{$('grammarTools').close();studioUI.setTab('simulate');},buttons);
  }

  if (window.siteStudio) window.siteStudio.onBuild=(text,error,diagnostics)=>{
    lastBuild={text,error,diagnostics};
    report=null; reportModel=null;
    window.siteStudio.onResult?.(text,error);
  };
  const engineeringButton = document.createElement('button');
  engineeringButton.type='button';
  engineeringButton.className='studio-command soft';
  engineeringButton.textContent='Engineering checks and traces';
  engineeringButton.onclick=()=>{
    $('grammarToolsButton').click();
    $('grammarTools').querySelector('[data-section=engineering]').click();
  };
  $('studioSimulationPanel').append(engineeringButton);
  PaperGrammarAuthoring.mount({
    read:()=>source.value, accepted:()=>activeModel?.native, acceptedCurrent:()=>!!current(),
    partRange:part=>part.utf16Range||nativeSourceSpans(activeSource||'')(part.span),
    setSource:text=>{source.value=text;source.dispatchEvent(new Event('input',{bubbles:true}));editor.refresh();},
    select:(start,end)=>{source.focus();source.setSelectionRange(start,end);editor.refresh();},
    openSource:(name,text)=>{
      if (source.value.trim() && !confirm('Replace the current draft with '+name+'? Save any changes first.')) return false;
      if (window.siteStudio) window.siteStudio.importing=true;
      loadText(name,text,{sourceOnly:'Linux library · select Build to test this source.'},'73','0','native');
      if (window.siteStudio) window.siteStudio.importing=false;
      window.siteStudio?.cover('');
      studioUI.setTab('grammar');
      return true;
    },
    build:()=>build(true,false,true),
    saveReport:text=>download('PaperStudio-compatibility.json',text),
    report:()=>report?.source===source.value && reportModel===activeModel ? report : null,
    engineering,cancel,pause
  });
})();
