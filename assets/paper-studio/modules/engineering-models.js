// SI equations and input domains from Linux grammar/engineering/energy-power/epg-v1/physics.py.
const engineeringModels = [
  ['Ohm’s law','V',['Current (A)','Resistance (Ω)'],(i,r)=>i*r,[,0]],
  ['Pressure','Pa',['Force (N)','Area (m²)'],(f,a)=>f/a,[,Number.MIN_VALUE]],
  ['Electrical power','W',['Voltage (V)','Current (A)'],(v,i)=>v*i],
  ['Fluid power','W',['Pressure difference (Pa)','Flow (m³/s)'],(p,q)=>p*q],
  ['Shaft power','W',['Torque (N·m)','Angular speed (rad/s)'],(t,w)=>t*w],
  ['Solar power','W',['Irradiance (W/m²)','Area (m²)','Efficiency (0–1)'],(g,a,e)=>g*a*e,[0,0,0],[,,1]],
  ['Capacitor step','V',['Voltage (V)','Capacitance (F)','Input current (A)','Time step (s)'],
    (v,c,i,dt)=>v+i*dt/c,[,Number.MIN_VALUE,,0]],
  ['Flywheel step','rad/s',['Angular speed (rad/s)','Inertia (kg·m²)','Net torque (N·m)','Time step (s)'],
    (w,j,t,dt)=>w+t*dt/j,[,Number.MIN_VALUE,,0]],
  ['Elastic stress','Pa',['Young’s modulus (Pa)','Extension (m)','Original length (m)'],
    (e,x,l)=>e*x/l,[0,,Number.MIN_VALUE]],
  ['AC transformer','V RMS',['Input (V RMS)','Primary turns','Secondary turns'],
    (v,p,s)=>v*s/p,[,Number.MIN_VALUE,Number.MIN_VALUE]]
];
function evaluateEngineeringModel(index, values) {
  const [,,labels,compute,min=[],max=[]] = engineeringModels[index];
  if(values.length!==labels.length || values.some((value,i)=>!Number.isFinite(value) ||
      value<(min[i]??-Infinity) || value>(max[i]??Infinity))) throw Error('Check input ranges and units.');
  const result=compute(...values);
  if(!Number.isFinite(result)) throw Error('Result outside numeric range.');
  return result;
}
if (typeof module!=='undefined') module.exports={engineeringModels,evaluateEngineeringModel};
