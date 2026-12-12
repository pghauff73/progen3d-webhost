// Analyze exactly one snapshot. No filesystem or network imports for the Linux checks.
importScripts('grammar-authoring.js');

async function loadChecks() {
  const response = await fetch('engineering.wasm');
  if (!response.ok) throw Error('Linux analysis module unavailable');
  const unsupported = () => 8; // WASI EBADF
  const {instance} = await WebAssembly.instantiate(await response.arrayBuffer(), {
    wasi_snapshot_preview1: {fd_close:unsupported, fd_seek:unsupported, fd_write:unsupported}
  });
  const kernel = instance.exports;
  kernel._initialize();
  const encoder = new TextEncoder();
  const strings = new Map();
  function store(value) {
    if (!strings.has(value)) {
      const bytes = encoder.encode(value+'\0');
      const ptr = kernel.storage(bytes.length);
      if (!ptr) throw Error('Engineering data exceeds available memory');
      new Uint8Array(kernel.memory.buffer, ptr, bytes.length).set(bytes);
      strings.set(value, ptr);
    }
    return strings.get(value);
  }
  return {kernel, store};
}

function energyGraph(text, kernel, store) {
  // Literal declarations only. Never infer a power path from geometric proximity.
  const {invocations, tokens} = PaperGrammarAuthoring.inspect(text);
  const calls = new Map(invocations.map(c => [c.start,c]));
  const ranges = new Map(), modeled = new Set(), links = [], scopes = [];
  const aliases = new Set(['PermanentMagnetMotor','PermanentMagnetMotorStator','BrushedDCMotor',
    'BrushlessDCMotor','InductionMotor','LinearElectricMotor','SynchronousMotor']);
  let pending = null, count = 0;
  for (const token of tokens) {
    if (token.text === '[') {
      scopes.push(pending ?? scopes.at(-1));
      pending = null;
    } else if (token.text === ']') scopes.pop();
    const call = calls.get(token.start);
    if (!call || !['Object','Interface','Connect'].includes(call.name)) continue;
    if (++count > 8000 || call.end-call.start > 8192) throw Error('Energy declaration budget exceeded');
    const fields = {};
    for (const field of text.slice(call.open,call.end).matchAll(/\b(id|class|type|source|target)\s*\(\s*([\w.-]+)(?:\s+([\w.-]+))?\s*\)/g))
      fields[field[1]] = [field[2],field[3]];
    const id = fields.id?.[0], type = fields.type?.[0];
    if (call.name === 'Object') {
      pending = {id, kind:fields.class?.[0], ports:[], range:[call.start,call.end]};
      if (id && pending.kind) {
        if (modeled.size >= 1000) throw Error('Energy object budget exceeded');
        ranges.set(id,pending.range);
      }
    } else if (id && call.name === 'Interface' && type) {
      scopes.at(-1)?.ports.push([id,type]);
    } else if (id && ['Powers','ConnectedTo'].includes(type) && fields.source?.[1] && fields.target?.[1]) {
      ranges.set(id,[call.start,call.end]);
      links.push([id,...fields.source,...fields.target]);
    }
    if (call.name === 'Object' && id && pending.kind) modeled.add(pending);
  }
  const known = new Set();
  for (const {id,kind,ports} of modeled) {
    if (!kernel.component(store(id),store(aliases.has(kind)?'ElectricMotor':kind))) continue;
    known.add(id);
    for (const [port,type] of ports) kernel.port(store(port),store(type));
  }
  for (const link of links) if (known.has(link[1]) || known.has(link[3]))
    kernel.connectPorts(...link.map(store));
  return ranges;
}

self.onmessage = async ({data:{source,parts,buffer}}) => {
  try {
    const {kernel,store} = await loadChecks();
    const ranges = energyGraph(source,kernel,store);
    const stream = new Float32Array(buffer);
    let total = 0;
    for (const [index,part] of parts.entries()) {
      total += part.count;
      if (total > 450000 || parts.length > 1500 || part.count%3 || (part.first+part.count)*8>stream.length)
        throw Error('Invalid or oversized mesh for solid checks');
      if (!part.count) continue;
      const ptr = kernel.vertices(part.count);
      const xyz = new Float32Array(kernel.memory.buffer,ptr,part.count*3);
      for (let i=0; i<part.count; i++) {
        const offset = (part.first+i)*8;
        for (let j=0;j<3;j++) xyz[i*3+j]=stream[offset+j];
      }
      kernel.addMesh(index,Boolean(part.object));
    }
    const ptr = kernel.inspectScene();
    const bytes = new Uint8Array(kernel.memory.buffer,ptr);
    const rows = new TextDecoder().decode(bytes.subarray(0,bytes.indexOf(0))).trim().split('\n');
    const [,components,solids] = rows.shift().split('\t');
    const findings = [], contacts = [];
    for (const row of rows) {
      const [code,id,level,detail] = row.split('\t');
      if (code === 'contact') {
        contacts.push({a:Number(id)+1,b:Number(level)+1,ratio:Number(detail)});
        continue;
      }
      const energy = code.startsWith('EPG');
      const part = parts[id];
      const label = energy || !part ? id : (part.object || part.type)+' #'+(Number(id)+1);
      findings.push({code,level,message:code+' · '+label+' · '+detail,
        range:energy?ranges.get(id):undefined,span:energy?undefined:part?.span});
    }
    postMessage({components:Number(components),solids:Number(solids),contacts,findings});
  } catch (error) { postMessage({error:error.message}); }
};
