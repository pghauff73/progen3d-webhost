// Interpreter for the registered-mesh subset used by the ten native v2.2 previews.
export const vehicleNames = ['Reference', 'Track', 'Aero', 'Crossover'];
export const previewNames = vehicleNames.flatMap(name => ['Closed', 'Open'].map(state =>
  [name+' · '+state, 'MCSMv22_'+name.toLowerCase()+'_'+state+'_Preview.p3d']))
  .concat([['Family · Closed','MCSMv22_Closed_Family_Preview.p3d'],
           ['Family · Engineering','MCSMv22_Engineering_Family_Preview.p3d']]);
const keyPattern = /^MCSMv22(Reference|Track|Aero|Crossover)(FixedBody|ClosuresClosed|ClosuresOpen|GlassClosed|GlassOpen|Suspension|NominalTyre|TyreSweep)Mesh$/;
const instruction = /^GeneratedMeshReference\(\s*meshKey\((\w+)\)\s*detail\((LOD[0123])\)\s*topology\(surface\)\s*\)\s*material\((redmetallicpaint|charcoalroughmetal|smokytransparentglass|charcoalroughrubber)\)\s*alpha\(([^)]+)\)\s*texscale\(([^)]+)\)\s*$/;
export function compileVehicle(source) {
  if (source.length > 131072) throw Error('Vehicle grammar exceeds 128 KiB.');
  const text = source.replace(/#[^\n]*|\/\/[^\n]*/g, comment=>' '.repeat(comment.length));
  const headers = [...text.matchAll(/^[ \t]*([a-zA-Z_]\w*)[ \t]*->[ \t]*/gm)];
  if (!headers.length || text.slice(0,headers[0].index).trim()) throw Error('A named entry rule is required.');
  const rules = new Map(), parts=[];
  function problem(position,message) { throw Error('Line '+(text.slice(0,position).split('\n').length)+': '+message); }
  headers.forEach((header,i)=>{
    if (rules.has(header[1])) problem(header.index, 'Duplicate rule '+header[1]);
    const ops=[], end=headers[i+1]?.index ?? text.length;
    for (let pos=header.index+header[0].length; pos<end;) {
      if (/\s/.test(text[pos])) {pos++;continue}
      const start=pos, token=/^(?:!I|\w+|\[|\])/.exec(text.slice(pos,end))?.[0];
      if (!token) problem(pos,'Unexpected character '+text[pos]);
      pos+=token.length;
      if (text[pos]!=='(') {ops.push({token,start,end:pos});continue}
      let depth=1, argStart=++pos;
      while (pos<end && depth) {const ch=text[pos++];if(ch==='(')depth++;if(ch===')')depth--;}
      if (depth) problem(start,'Unclosed '+token+' call');
      const arg=text.slice(argStart,pos-1).trim();
      if (token==='Object'||token==='Interface') continue; // descriptive metadata only
      if (token==='T') {
        const xyz=arg.split(/\s+/).map(Number);
        if (xyz.length!==3 || !xyz.every(n=>Number.isFinite(n)&&Math.abs(n)<=1e6)) problem(start,'Expected three finite offsets within ±1,000,000.');
        ops.push({token,start,xyz});continue;
      }
      if (token!=='!I') problem(start,'Unsupported operation '+token);
      const fields=instruction.exec(arg);
      if (!fields || !keyPattern.test(fields[1])) problem(start,'Expected a registered MCSMv2.2 surface mesh.');
      const [,key,lod,material,opacity,texscale]=fields;
      const alpha=Number(opacity),scale=Number(texscale);
      if (!Number.isFinite(alpha)||alpha<0||alpha>1||!Number.isFinite(scale)||scale<=0) problem(start,'Invalid alpha or texture scale.');
      ops.push({token,start,end:pos,key,lod,material,alpha,texscale:scale});
    }
    rules.set(header[1],ops);
  });
  let budget=16384;
  function expand(name,position,ancestors) {
    const stack=[];
    for (const op of rules.get(name)) {
      if (--budget<0) problem(op.start,'Expansion limit reached.');
      switch(op.token) {
        case '[':stack.push(position.slice());break;
        case ']':if(!stack.length)problem(op.start,'Unmatched closing bracket');position=stack.pop();break;
        case 'T':position=position.map((n,i)=>n+op.xyz[i]);break;
        case '!I':
          if(parts.length>=128)problem(op.start,'Preview limit is 128 component instances.');
          parts.push({...op,name,position:position.slice()});break;
        default:
          if (!rules.has(op.token)) problem(op.start,'Unknown rule '+op.token);
          if (ancestors.includes(op.token)||ancestors.length>64) problem(op.start,'Recursive rule or excessive nesting.');
          position=expand(op.token,position,[...ancestors,op.token]);
      }
    }
    if(stack.length)throw Error('Unclosed bracket in '+name);
    return position;
  }
  expand(headers[0][1],[0,0,0],[headers[0][1]]);
  if (!parts.length) throw Error('No registered meshes in this grammar.');
  return parts;
}
