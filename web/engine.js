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
const cities=[
  {id:'la',title:'Downtown LA',zone:'America/Los_Angeles',lat:34.0505,lon:-118.2479},
  {id:'chi',title:'Chicago',zone:'America/Chicago',lat:41.8837,lon:-87.6325}
];
function dayKey(date=new Date()){
  return date.toLocaleDateString('sv-SE',{timeZone:cities[0].zone,year:'numeric',month:'2-digit',day:'2-digit'})
}
function localStamp(date){
  return date.toLocaleDateString('en-US',{timeZone:cities[0].zone,weekday:'long',month:'short',day:'numeric'}).toUpperCase()
}
function condition(code){
  if(!Number.isInteger(code))throw Error('Weather code unavailable');
  if(code<=3)return ['Clear','Mostly clear','Partly cloudy','Overcast'][code];
  if(code<=48)return 'Fog';
  if(code<=55)return 'Drizzle';
  if(code<=57)return 'Freezing drizzle';
  if(code<=65)return ['Light rain','Rain','Heavy rain'][(code-61)/2]||'Rain';
  if(code<=67)return 'Freezing rain';
  if(code<=77)return 'Snow';
  if(code<=82)return 'Rain showers';
  if(code<=86)return 'Snow showers';
  return code===95?'Thunderstorms':'Storms with hail'
}
function formatReading(body,day=dayKey()){
  const d=body.daily,i=d.time.indexOf(day),hi=d.temperature_2m_max[i],lo=d.temperature_2m_min[i];
  if(i<0||![hi,lo].every(Number.isFinite)||body.daily_units.temperature_2m_max!=='°F')throw Error('Missing daily weather data');
  return {day,temp:Math.round(hi)+'°',sky:condition(d.weather_code[i]),range:'LOW  '+Math.round(lo)+'°F'}
}
async function readWeather(city){
  const params=new URLSearchParams({latitude:city.lat,longitude:city.lon,timezone:city.zone,forecast_days:1,past_days:1,
    daily:'temperature_2m_max,temperature_2m_min,weather_code',temperature_unit:'fahrenheit'});
  const result=await fetch('https://api.open-meteo.com/v1/forecast?'+params,{cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(12000)});
  if(!result.ok)throw Error('Weather unavailable');
  return formatReading(await result.json())
}
function demo(){
  const text=(x,y,w,h,text,size,props={})=>layer('text',x,y,w,h,{text,size,...props});
  const mono={font:'Mono',bold:true};
  const layers=[];
  for(const [i,city] of cities.entries()){
    const y=42+i*311,key=k=>'{{'+city.id+'_'+k+'}}';
    layers.push(
      text(44,y,590,38,key('local'),26,mono),
      text(642,y,267,38,'HIGH  °F',23,{...mono,align:'right',color:RED}),
      text(40,y+57,568,102,city.title,77,{font:'Editorial'}),
      text(603,y+48,314,130,key('temp'),119,{bold:true,color:RED,align:'right'}),
      text(46,y+179,490,58,key('sky'),41,{bold:true}),
      text(529,y+179,382,58,key('range'),33,{...mono,align:'right'}),
      layer('box',44,y+260,872,3)
    )
  }
  layers.pop();
  return {version:1,weather:true,daily:true,data:{la_temp:'—',chi_temp:'—',la_sky:'Awaiting weather',chi_sky:'Awaiting weather',la_range:'',chi_range:''},layers}
}
function weatherData(data,readings){
  const values={...data};
  for(const {id} of cities)for(const name of ['temp','sky','range'])values[id+'_'+name]=readings[id]?.[name]??(name==='sky'?'Unavailable':'—');
  return values
}
function interpolate(str,data,now=new Date()){
  const d={...data,date:now.toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric'}).toUpperCase(),clock:now.toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit'})};
  for(const city of cities)if(str.includes('{{'+city.id+'_local}}'))d[city.id+'_local']=localStamp(now,city.zone);
  return String(str).replace(/\{\{([\w.-]+)\}\}/g,(_,k)=> Object.hasOwn(d,k)?String(d[k]):'—')
}
const imageCache=new Map();
async function decode(src){
  const img=new Image();img.src=src;await img.decode();return img
}
function validate(doc){
  if(doc?.weather&&Array.isArray(doc.layers)){
    doc.layers=doc.layers.filter(l=>!/^°F\s+\/\s+WEATHER BY OPEN-METEO$/i.test(l?.text));
    for(const l of doc.layers)if(l?.type==='text'&&typeof l.text==='string')l.text=l.text.replace(/\s*[·/|–-]?\s*\{\{clock\}\}/g,'');
  }
  if(doc?.weather&&!doc.daily&&Array.isArray(doc.layers)){
    for(const {id} of cities){
      const stamp=doc.layers.find(l=>l?.text==='{{'+id+'_local}}');
      const temp=doc.layers.find(l=>l?.text==='{{'+id+'_temp}}');
      if(stamp&&temp&&stamp.x===44&&stamp.w===865&&temp.x===603&&temp.size===132){
        stamp.w=590;
        temp.y=stamp.y+48;temp.h=130;temp.size=119;
        doc.layers.push(layer('text',642,stamp.y,267,38,{text:'HIGH  °F',size:23,font:'Mono',bold:true,align:'right',color:RED}));
      }
    }
    doc.daily=true
  }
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
