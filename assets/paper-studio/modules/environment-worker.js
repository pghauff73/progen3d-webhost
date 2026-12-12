// Radiance RGBE panorama -> linear, roughness-prefiltered cube faces.
// Only the conventional -Y +X orientation is accepted, never guess the axes.
function panorama(buffer) {
  const bytes=new Uint8Array(buffer);
  let cursor=0;
  function byte() {
    if(cursor>=bytes.length) throw Error('Incomplete HDR image');
    return bytes[cursor++];
  }
  function line() {
    let s='',b;
    while((b=byte())!==10) {
      if(cursor>16384) throw Error('Invalid HDR header');
      if(b!==13) s+=String.fromCharCode(b);
    }
    return s;
  }
  if(!['#?RADIANCE','#?RGBE'].includes(line())) throw Error('Choose a Radiance .hdr panorama');
  let header,format=false;
  while((header=line())) if(header==='FORMAT=32-bit_rle_rgbe')format=true;
  const size=/^-Y\s+(\d+)\s+\+X\s+(\d+)$/.exec(line());
  if(!format||!size) throw Error('Expected RGBE with -Y +X orientation');
  const h=Number(size[1]),w=Number(size[2]);
  if(w!==2*h || w<8 || w>8192) throw Error('Use a 2:1 panorama up to 8192 × 4096');
  const image=new Uint8Array(w*h*4);
  for(let y=0;y<h;y++) {
    const start=y*w*4;
    if(bytes[cursor]!==2 || bytes[cursor+1]!==2 || (bytes[cursor+2]&128)) {
      if(cursor+w*4>bytes.length) throw Error('Truncated RGBE scanline');
      image.set(bytes.subarray(cursor,cursor+w*4),start); cursor+=w*4;
      continue;
    }
    cursor+=2;
    if((byte()<<8 | byte())!==w) throw Error('Incorrect scanline width');
    for(let c=0;c<4;c++) {
      let x=0;
      while(x<w) {
        const code=byte(),count=code>128?code-128:code;
        if(!count||x+count>w) throw Error('Invalid HDR run');
        const value=code>128?byte():0;
        for(let i=0;i<count;i++)image[start+4*(x++)+c]=code>128?value:byte();
      }
    }
  }
  return (x,y,z)=>{
    const u=Math.floor((.5+Math.atan2(z,x)/(2*Math.PI))*w)%w;
    const v=Math.min(h-1,Math.floor(Math.acos(Math.min(1,Math.max(-1,y)))*h/Math.PI));
    const i=4*(v*w+u), scale=image[i+3]?2**(image[i+3]-136):0;
    return [image[i]*scale,image[i+1]*scale,image[i+2]*scale];
  };
}

function rig(name) {
  if(name==='coast') return (x,y,z)=>{
    const sun=16*Math.max(0,.6*x+.8*y)**160;
    const t=Math.max(0,y),g=Math.max(0,-y);
    return [1-.77*t-.85*g+sun,1.1-.56*t-.93*g+.84*sun,1.22-.22*t-1.02*g+.65*sun];
  };
  const dark=name==='night';
  return (x,y,z)=>{
    const key=9*Math.max(0,-.8*x+.6*y)**26;
    const strip=x>.65&&Math.abs(z)<.26&&y>-.24&&y<.78?4:0;
    const bounce=(dark ? .055 : .27)*(1+.65*y);
    return dark?[bounce+.3*key+strip,bounce+.53*key+.29*strip,bounce+key+.12*strip]:
      [bounce+key+.69*strip,bounce+.95*key+.85*strip,bounce+.86*key+strip];
  };
}

function direction(face,u,v) {
  const p=[[1,-v,-u],[-1,-v,u],[u,1,v],[u,-1,-v],[u,-v,1],[-u,-v,-1]][face];
  const length=Math.hypot(...p);
  return p.map(c=>c/length);
}

// Hammersley samples, reflected around the sampled GGX half-vector.
// A separate cosine-weighted convolution supplies diffuse irradiance / pi.
function kernel(rough,diffuse) {
  if(!rough&&!diffuse)return [[0,0,1]];
  const samples=[],count=diffuse?128:64;
  for(let i=0;i<count;i++) {
    let v=0;
    for(let j=i,k=.5;j;j>>=1,k*=.5) v+=(j&1)*k;
    const phi=2*Math.PI*i/count;
    const z=diffuse?Math.sqrt(1-v):2*(1-v)/(1+(rough**4-1)*v)-1;
    if(z<=0)continue;
    const r=Math.sqrt(1-z*z);
    samples.push([r*Math.cos(phi),r*Math.sin(phi),z]);
  }
  return samples;
}
function filter(sample,size,rough,diffuse) {
  const taps=kernel(rough,diffuse);
  const faces=[];
  for(let f=0;f<6;f++) {
    const pixels=new Float32Array(size*size*4);
    for(let j=0;j<size;j++)for(let i=0;i<size;i++) {
      const [x,y,z]=direction(f,(2*i+1)/size-1,(2*j+1)/size-1);
      const inv=1/Math.hypot(x,z),tx=z*inv,tz=-x*inv;
      const bx=y*tz,by=z*tx-x*tz,bz=-y*tx;
      let r=0,g=0,b=0,total=0;
      for(const [a,c,d] of taps) {
        const value=sample(tx*a+bx*c+x*d,by*c+y*d,tz*a+bz*c+z*d);
        const weight=diffuse?1:d;
        r+=value[0]*weight;g+=value[1]*weight;b+=value[2]*weight;total+=weight;
      }
      const k=(j*size+i)*4;
      pixels[k]=Math.min(60000,r/total);pixels[k+1]=Math.min(60000,g/total);
      pixels[k+2]=Math.min(60000,b/total);pixels[k+3]=1;
    }
    faces.push(pixels);
  }
  return faces;
}
self.onmessage=({data})=>{
  try {
    const sample=data.file?panorama(data.file):rig(data.name);
    const levels=Array.from({length:6},(_,level)=>filter(sample,128>>level,level/5,false));
    const diffuse=filter(sample,16,1,true);
    postMessage({levels,diffuse},[...levels.flat(),...diffuse].map(face=>face.buffer));
  } catch(error) { postMessage({error:error.message}); }
};
