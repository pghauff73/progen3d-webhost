'use strict';
// Exercise the shipped WASM and worker without a backend or browser.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const crypto = require('node:crypto');
const vm = require('node:vm');
const path = require('node:path');
const modules = path.resolve(__dirname,'../../assets/paper-studio/modules');
const {evaluateEngineeringModel} = require(path.join(modules,'engineering-models.js'));
const library = require(path.join(modules,'linux-reference/catalogue.json'));
const read = file => fs.readFileSync(path.join(modules,file));
assert.equal(library.entries.length,352);
for (const entry of library.entries) {
  const bytes = read(entry.path.slice('modules/'.length));
  assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'),entry.sha256,entry.id);
}
for (const [index,[inputs,expected]] of [
  [[2,4],8],[[10,2],5],[[12,3],36],[[20,.25],5],[[8,3],24],
  [[800,2,.25],400],[[3,.5,2,.25],4],[[2,4,8,.5],3],[[100,.5,2],25],[[10,2,4],20]
].entries()) assert.equal(evaluateEngineeringModel(index,inputs),expected);
assert.throws(()=>evaluateEngineeringModel(1,[1,0]));
assert.throws(()=>evaluateEngineeringModel(5,[800,2,1.1]));

const context = vm.createContext({
  self:{}, TextEncoder, TextDecoder, WebAssembly,
  importScripts:file=>vm.runInContext(read(file).toString(),context),
  fetch:async file=>({ok:true,arrayBuffer:()=>read(file)})
});
context.importScripts('engineering-worker.js');
async function check(source,vertices=[]) {
  const stream=new Float32Array(vertices.length*8);
  vertices.forEach((v,i)=>stream.set(v,i*8));
  const parts=vertices.length?[{first:0,count:vertices.length,type:'fixture'}]:[];
  let report;
  context.postMessage=value=>{report=value;};
  await context.self.onmessage({data:{source,parts,buffer:stream.buffer}});
  assert.ok(!report.error,report.error);
  return report;
}
async function test() {
  const energy = name=>read('linux-reference/sources/grammar/engineering/energy-power/epg-v1/'+name+'.p3d').toString();
  const motor = energy('PoweredMotor');
  const complete=await check(motor);
  assert.equal(complete.components,6);
  assert.equal(complete.findings.length,0);
  assert.equal((await check(energy('ComponentLibrary'))).components,72);
  for (const [source,code] of [
    [motor.replace('Connect(id(MotorFeed)', '# Connect(id(MotorFeed)'), 'EPG001'],
    [energy('MixedDomains'),'EPG002'],
    [motor.replace('target(Shoulder PowerIn)','target(Shoulder ShaftOut)'),'EPG003'],
    [motor.replace('target(Shoulder PowerIn)','target(Shoulder Missing)'),'EPG004'],
    [motor.replace('id(MotorFeed)','id(Supply)'),'EPG005']
  ]) assert.ok((await check(source)).findings.some(item=>item.code===code),code);
  const face=[[0,0,0],[1,0,0],[0,1,0]];
  assert.ok((await check('',face)).findings.some(x=>x.code==='SIC001'));
  assert.ok((await check('',[...face,face[1],face[0],[0,0,1],face[0],face[1],[0,-1,0]])).findings.some(x=>x.code==='SIC002'));
  assert.ok((await check('',[face[0],face[1],face[0]])).findings.some(x=>x.code==='SIC003'));
  console.log('Linux reference hashes, SI equations, energy graphs and solid checks passed.');
}
test().catch(error=>{console.error(error);process.exitCode=1;});
