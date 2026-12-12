// A recipe is a versioned texture identifier. Changes to the generator require
// a new version so that published grammars keep their original appearance.
const PaperMaterials = (() => {
  const presets = [
    // family, finish, dark and light pigments, roughness, metal, relief, scale
    ['wood','Smoked walnut','311b16','cb8650',.44,0,.36,5],
    ['wood','Honey oak','85502c','f8d999',.54,0,.41,8],
    ['marble','Carrara','4c515b','fffaf0',.21,0,.13,3],
    ['marble','Forest marble','092b29','a4d8ba',.26,0,.15,5],
    ['stone','Rose granite','473b42','f3c7ae',.52,0,.46,18],
    ['stone','Basalt','18212a','77818a',.81,0,.72,12],
    ['cast','Cast concrete','666460','e8e2d7',.85,0,.62,6],
    ['cast','Lime plaster','bcaa92','fff7e4',.93,0,.39,12],
    ['brick','Kiln brick','883523','e1925c',.82,0,.84,4],
    ['tile','Celadon tile','28776e','b3e1c9',.16,0,.65,5],
    ['tile','Cobalt glaze','142050','3a82c0',.19,0,.61,8],
    ['metal','Satin steel','677282','f1f6ff',.33,1,.24,7],
    ['metal','Brushed brass','945320','ffe49b',.29,1,.27,10],
    ['oxide','Verdigris','32786c','eb9860',.32,1,.57,4],
    ['oxide','Rust bloom','a24c22','a9b5c0',.39,1,.74,6],
    ['weave','Indigo twill','132449','759dcc',.86,0,.76,12],
    ['weave','Natural linen','9e8063','fff2cc',.91,0,.69,8],
    ['leather','Saddle leather','42190c','bb673b',.51,0,.62,16],
    ['leather','Graphite hide','101018','58545a',.46,0,.58,22],
    ['chips','Terrazzo','563a49','f8decb',.3,0,.17,14]
  ].map(([family,name,a,b,roughness,metallic,relief,scale],index)=>
    ({family,name,a,b,roughness,metallic,relief,scale,index,seed:137+index*13,wear:30}));
  const id=p=>['lab1',p.index,p.seed,p.scale,p.wear,p.a,p.b].join('_');
  function parse(key){
    const m=/^lab1_(\d{1,2})_(\d{1,5})_(\d{1,2})_(\d{1,3})_([a-f0-9]{6})_([a-f0-9]{6})$/.exec(key);
    if(!m||!presets[+m[1]]||+m[2]>65535||+m[3]<1||+m[3]>24||+m[4]>100)return null;
    return {...presets[+m[1]],seed:+m[2],scale:+m[3],wear:+m[4],a:m[5],b:m[6]};
  }
  const clamp=x=>Math.max(0,Math.min(1,x));
  const fract=x=>x-Math.floor(x);
  const fade=x=>x*x*(3-2*x);
  const ramp=(a,b,x)=>fade(clamp((x-a)/(b-a)));
  function hash(i,j,n,m,s){
    let h=Math.imul((i%n+n)%n,1597334677)^Math.imul((j%m+m)%m,3812015801)^s;
    h=Math.imul(h^(h>>>16),0x7feb352d);
    h=Math.imul(h^(h>>>15),0x846ca68b);
    return ((h^(h>>>16))>>>0)/4294967296;
  }
  function noise(u,v,n,m,s){
    const x=u*n,y=v*m,i=Math.floor(x),j=Math.floor(y),a=fade(x-i),b=fade(y-j);
    return (hash(i,j,n,m,s)*(1-a)+hash(i+1,j,n,m,s)*a)*(1-b)
      +(hash(i,j+1,n,m,s)*(1-a)+hash(i+1,j+1,n,m,s)*a)*b;
  }
  function cells(u,v,n,s){
    const x=u*n,y=v*n;
    let first=10,second=10,value=0;
    for(let j=Math.floor(y)-1;j<=Math.floor(y)+1;j++)for(let i=Math.floor(x)-1;i<=Math.floor(x)+1;i++){
      const dx=i+.1+.8*hash(i,j,n,n,s)-x,dy=j+.1+.8*hash(i,j,n,n,s+17)-y,d=dx*dx+dy*dy;
      if(d<first){second=first;first=d;value=hash(i,j,n,n,s+31)}
      else second=Math.min(second,d);
    }
    return [Math.sqrt(second)-Math.sqrt(first),value,Math.sqrt(first)];
  }
  // All noise lattices wrap at integral frequencies, including staggered rows.
  function field(p,u,v){
    const n=p.scale,s=p.seed,tau=Math.PI*2,w=p.wear/100;
    const cloud=noise(u,v,n,n,s)*.57+noise(u,v,2*n,2*n,s+1)*.27+noise(u,v,4*n,4*n,s+2)*.16;
    const grit=noise(u,v,173,173,s+15)-.5, detail=noise(u,v,51,51,s+3)-.5;
    const worn=ramp(.58-w*.36,.76-w*.36,cloud+detail*.19+grit*.12);
    let tone=cloud,h=cloud*.3+.35,rough=0,metal=1,grout=0;
    switch(p.family){
      case 'wood': {
        const y=v+(cloud-.5)*.32/n+.06*noise(u,v,2,3,s);
        const ring=fract(y*n*3+.55*noise(u,v,4,7,s+2));
        const fiber=noise(u,y,7,174,s+8);
        tone=.22+.43*fiber+.32*ring-.24*ramp(.82,1,ring)+.19*(cloud-.5);
        h=.25+.55*fiber+.15*ring;
        break;
      }
      case 'marble': {
        let vein=Math.abs(Math.sin(tau*(u+v+cloud*n*.29+detail*.024)));
        tone=.78+.22*cloud-(1-ramp(0,.21,vein))*.56-.18*(1-ramp(0,.65,vein));
        h=.5+tone*.08;break;
      }
      case 'chips': case 'stone': case 'leather': {
        const [edge,grain,d]=cells(u+detail*.13/n,v+cloud*.24/n,n,s);
        if(p.family==='leather'){
          h=.21+.41*ramp(0,.17,edge)+.13*detail-d*.15;
          tone=h+.22*cloud;rough=.22*(.52-h);
        }else if(p.family==='chips'){
          tone=d<.31+detail*.12?grain*.78:.91+grit*.09;h=.5+tone*.08;
        }else{
          tone=.47*grain+.25*cloud+.16+.38*grit+.23*detail;
          h=.25+.47*tone+.16*grit;
        }break;
      }
      case 'cast': {
        const pit=1-ramp(0,.15,cells(u,v,n*3,s)[2]);
        tone=.32+.44*cloud+.24*detail+.23*grit-.41*pit;
        h=.52+.19*detail+.16*grit-.36*pit;break;
      }
      case 'brick': case 'tile': {
        const brick=p.family==='brick',rows=brick?2*n:n;
        const y=v*rows,x=u*n+(brick?Math.floor(y)%2*.5:0);
        const dist=Math.min((.5-Math.abs(fract(x)-.5))*(brick?2:1),.5-Math.abs(fract(y)-.5));
        const edge=dist+(brick?.043:.006)*detail;
        grout=1-ramp(.018,.044,edge);
        h=.18+.51*ramp(.01,.085,edge)+detail*(brick?.17:.035);
        tone=.44+.52*(hash(Math.floor(x),Math.floor(y),n,rows,s)-.5)+.27*(cloud-.5)+detail*(brick?.37:.12);
        rough=.48*grout;break;
      }
      case 'metal': {
        const streak=noise(u,v,n,186,s+2);
        tone=.28+.56*streak+.12*cloud;h=.36+.27*streak;rough=.3*(.5-streak);break;
      }
      case 'oxide':
        metal=1-worn;tone=metal*.84+.08+.21*detail;
        h=.46+worn*(.19+.32*grit);rough=worn*.48;break;
      case 'weave': {
        const x=u*n*2,y=v*n*2;
        const warp=(Math.floor(x)+Math.floor(y))%2;
        const strand=Math.sin(Math.PI*fract(warp?x:y)),cross=Math.sin(Math.PI*fract(warp?y:x));
        h=.16+.58*strand+.18*cross;tone=.79*h+.16*warp+grit*.22;break;
      }
    }
    const wear=w*worn;
    return [clamp(tone+grit*.08-wear*.19),clamp(h+grit*.04-wear*.18),clamp(.5+rough+wear*.25-detail*.13),metal,grout];
  }
  function bake(key,size){
    const p=parse(key);
    if(!p||![64,128,256,512,1024].includes(size))throw Error('Unsupported material or resolution');
    const base=new Uint8ClampedArray(size*size*4),normal=new Uint8ClampedArray(base.length),height=new Uint8ClampedArray(size*size);
    const rgb=hex=>hex.match(/../g).map(x=>parseInt(x,16)),a=rgb(p.a),b=rgb(p.b);
    for(let i=0;i<height.length;i++){
      const [mix,h,r,m,g]=field(p,(i%size+.5)/size,(Math.floor(i/size)+.5)/size);
      for(let k=0;k<3;k++)base[i*4+k]=(a[k]+(b[k]-a[k])*mix)*(1-g)+g*(156+h*72);
      base[i*4+3]=255*r;normal[i*4+2]=255*m;height[i]=255*h;
    }
    for(let i=0;i<height.length;i++){
      const x=i%size,y=Math.floor(i/size),mask=size-1;
      const l=height[y*size+((x-1)&mask)],r=height[y*size+((x+1)&mask)];
      const t=height[((y-1)&mask)*size+x],b=height[((y+1)&mask)*size+x];
      normal[i*4]=128+(r-l)*size/256;
      normal[i*4+1]=128+(b-t)*size/256;
      normal[i*4+3]=255-Math.max(0,(l+r+t+b)*.25-height[i])*1.8;
    }
    return {key,size,base,normal,height};
  }
  return {presets,parse,id,bake,field};
})();
if(typeof module!=='undefined')module.exports=PaperMaterials;
