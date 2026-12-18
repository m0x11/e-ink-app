'use strict';
const W=960,H=672,PLANE=W*H/8,RED='#ce2326',BLACK='#141414',WHITE='#ffffff';
const $=id=>document.getElementById(id), utf=new TextEncoder();
function canvas(w=W,h=H){ const c=document.createElement('canvas'); c.width=w;c.height=h;return c }
function bytes64(bytes) {
  let result='';
  for(let i=0;i<bytes.length;i+=24576) result+=btoa(String.fromCharCode(...bytes.subarray(i,i+24576)));
  return result;
}
function un64(s){return Uint8Array.from(atob(s),c=>c.charCodeAt(0))}
function hex(b){return Array.from(b,x=>x.toString(16).padStart(2,'0')).join('')}
function download(name,data,mime='application/octet-stream'){
  const a=document.createElement('a'); a.href=URL.createObjectURL(new Blob([data],{type:mime})); a.download=name;a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}
const clamp=(x,min=0,max=1)=>Math.min(max,Math.max(min,x));
const bayer=[0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5];
function quantize(data,w,h,opts={}){
  const {contrast=100,exposure=0,red=100,style='diffuse'}=opts;
  const errors=new Float32Array((w+2)*4);
  for(let y=0;y<h;y++){
    const dir=(y&1)?-1:1, row=(y&1)*(w+2)*2, below=(1-(y&1))*(w+2)*2;
    errors.fill(0,below,below+(w+2)*2);
    for(let n=0;n<w;n++){
      const x=dir>0?n:w-1-n,i=4*(y*w+x),r=data[i],g=data[i+1],b=data[i+2];
      // Treat neutral tones as a mixture of black and paper. Red pigment
      // competes with paper for the lighter portion of saturated pixels.
      let a=clamp((r-Math.max(g,b)-14)/214 *red/100);
      let l=clamp((((.26*r+.64*g+.10*b)/255-.5)*contrast/100)+.5+exposure/100-.23*a,0,1-a);
      let ink=0;
      if(style==='diffuse'){
        const j=row+(x+1)*2,k=below+(x+1)*2;
        l+=errors[j];a+=errors[j+1];
        ink=a>l && a>1-l-a ? 2 : l>1-l-a?0:1;
        for(let t=0;t<2;t++){
          const e=(t?a-(ink===2):l-(ink===0))/16;
          errors[j+dir*2+t]+=7*e;errors[k-dir*2+t]+=3*e;errors[k+t]+=5*e;errors[k+dir*2+t]+=e;
        }
      }else{
        const dx=(x%6)-2.5,dy=(y%6)-2.5;
        const threshold=style==='dots'?clamp((dx*dx+dy*dy)/14,.02,.98):style==='ordered'?(bayer[(y%4)*4+x%4]+.5)/16:.5;
        ink=threshold<a?2:threshold<a+l?0:1;
      }
      data[i]=ink===2?206:ink===1?20:255;
      data[i+1]=ink===2?35:ink===1?20:255;
      data[i+2]=ink===2?38:ink===1?20:255;data[i+3]=255;
    }
  }
  return data
}
function frame(data){
  const out=new Uint8Array(PLANE*2);
  for(let p=0;p<W*H;p++){
    if(data[4*p+1]>128)continue;
    out[(p>>3)+(data[4*p]>128?PLANE:0)] |= 128>>(p&7);
  }
  return out
}
function paintPhoto(ctx,img,o,w=W,h=H){
  const flip=o.rotation%180!==0,iw=flip?img.height:img.width,ih=flip?img.width:img.height;
  const scale=(o.fit==='contain'?Math.min:Math.max)(w/iw,h/ih)*o.zoom/100;
  ctx.save();ctx.fillStyle=WHITE;ctx.fillRect(0,0,w,h);
  ctx.translate(w/2+o.x*w/100,h/2+o.y*h/100);
  ctx.rotate(o.rotation*Math.PI/180);ctx.scale(scale,scale);
  ctx.drawImage(img,-img.width/2,-img.height/2);ctx.restore();
  let pixels=ctx.getImageData(0,0,w,h);quantize(pixels.data,w,h,o);ctx.putImageData(pixels,0,0)
}
const defaults=()=>({rotation:0,x:0,y:0,zoom:100,contrast:110,exposure:0,red:105,style:'diffuse',fit:'cover'});
const fonts={Grotesk:'Arial, sans-serif',Editorial:'Georgia, serif',Mono:'Menlo, monospace'};
function layer(type,x,y,w,h,props={}){
  return {type,x,y,w,h,color:BLACK,text:'Text',size:42,font:'Grotesk',align:'left',bold:false,...props}
}
function demo(){
  const text=(x,y,w,h,text,size,props={})=>layer('text',x,y,w,h,{text,size,...props});
  const rule=y=>layer('box',44,y,872,3);
  const mono={font:'Mono',bold:true};
  return {version:1,data:{name:'Max',headline:'Out of office.',next:'Coffee with friends',time:'10 AM',note:'A good day to make something.',progress:72},layers:[
    layer('circle',45,43,26,26,{color:RED}),text(85,38,380,41,'{{name}}   /   DAILY',25,mono),
    text(492,38,423,41,'{{date}}',25,{...mono,align:'right'}),rule(99),
    text(36,127,891,150,'{{headline}}',118,{font:'Editorial'}),
    text(46,288,867,60,'{{note}}',40),rule(393),
    text(46,428,350,40,'UP NEXT',24,{...mono,color:RED}),
    text(44,475,660,77,'{{next}}',56,{bold:true}),
    text(686,475,230,77,'{{time}}',52,{bold:true,color:RED,align:'right'}),
    layer('meter',46,595,870,26,{color:RED,text:'{{progress}}'})
  ]}
}
function interpolate(str,data,now=new Date()){
  const d={...data,date:now.toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric'}).toUpperCase(),clock:now.toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit'})};
  return String(str).replace(/\{\{([\w.-]+)\}\}/g,(_,k)=> Object.hasOwn(d,k)?String(d[k]):'—')
}
const imageCache=new Map();
async function decode(src){
  const img=new Image();img.src=src;await img.decode();return img
}
function validate(doc){
  if(doc?.version!==1||!Array.isArray(doc.layers)||doc.layers.length>300||!doc.data||Array.isArray(doc.data)||typeof doc.data!=='object')throw Error('Choose a Max Ink layout JSON file.');
  for(const l of doc.layers){
    if(!l||!['text','box','circle','meter','image'].includes(l.type)||![l.x,l.y,l.w,l.h,l.size].every(Number.isFinite)||l.w<1||l.h<1||Math.max(l.w,l.h)>4000||l.size<1||l.size>1000||![BLACK,WHITE,RED].includes(l.color)||typeof l.text!=='string'||!Object.hasOwn(fonts,l.font)||!['left','center','right'].includes(l.align))throw Error('Invalid layer in layout.');
    if(l.type==='image' && !/^data:image\/png;base64,[a-zA-Z0-9+/=]+$/.test(l.src)) throw Error('Images must be embedded PNGs.')
  }
  return doc
}
async function assets(doc){
  for(const l of doc.layers)if(l.type==='image'&&!imageCache.has(l.src))imageCache.set(l.src,await decode(l.src));
}
function drawLayout(ctx,doc,now=new Date()){
  ctx.fillStyle=WHITE;ctx.fillRect(0,0,W,H);
  for(const l of doc.layers){
    const {x,y,w,h,size,color}=l;
    ctx.save();ctx.beginPath();ctx.rect(x,y,w,h);ctx.clip();ctx.fillStyle=color;
    const content=interpolate(l.text,doc.data,now);
    if(l.type==='box')ctx.fillRect(x,y,w,h);
    if(l.type==='circle'){ctx.beginPath();ctx.ellipse(x+w/2,y+h/2,w/2,h/2,0,0,2*Math.PI);ctx.fill()}
    if(l.type==='meter'){
      ctx.strokeStyle=color;ctx.lineWidth=3;ctx.strokeRect(x+1.5,y+1.5,w-3,h-3);
      ctx.fillRect(x,y,w*clamp(parseFloat(content)/100||0),h);
    }
    if(l.type==='image'){
      const img=imageCache.get(l.src);
      if(img)ctx.drawImage(img,x,y,w,h)
    }
    if(l.type==='text'){
      ctx.font=(l.bold?'bold ':'')+size+'px '+fonts[l.font];ctx.textBaseline='middle';ctx.textAlign=l.align;
      const lines=content.split('\n'),step=size*1.1;
      lines.forEach((line,i)=>ctx.fillText(line,x+w*({left:0,center:.5,right:1}[l.align]),y+h/2+(i-(lines.length-1)/2)*step,w));
    }
    ctx.restore();
  }
  // Map antialiasing to physical inks without dithering text edges.
  const pixels=ctx.getImageData(0,0,W,H),d=pixels.data;
  for(let i=0;i<d.length;i+=4){
    const ink=d[i+1]>140?0:d[i]>128?2:1;
    d[i]=ink===2?206:ink===1?20:255;d[i+1]=ink===2?35:ink===1?20:255;d[i+2]=ink===2?38:ink===1?20:255;
  }
  ctx.putImageData(pixels,0,0);
}
