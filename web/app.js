const screenCanvas=$('screen'),ctx=screenCanvas.getContext('2d',{willReadFrequently:true}),link=new Link();
let doc=demo(),mode='dashboard',selected=-1,undo=[],photo=null,o=defaults(),drag=null,photoTarget='gallery',profile=null,online=false,sending=false;
let transferError='',watchHandle,watchId,lastFrame='',pendingSave=false;
function notice(text,bad=false){$('status').textContent=text;$('status').classList.toggle('bad',bad)}
const fail=e=>{if(e.name!=='AbortError'&&e.name!=='NotFoundError')notice(e.message||String(e),true)};
function historyPoint(){
  undo.push({...doc,data:{...doc.data},version:1,layers:doc.layers.map(l=>({...l}))});
  if(undo.length>35)undo.shift();$('undo').disabled=false;
}
function persist(){
  try{localStorage.setItem('max-ink.v1',JSON.stringify(doc))}catch{notice('Browser storage unavailable or full. Use Save layout to keep a copy.',true)}
}
let sentDay='',readings={},weatherBusy=false,checkedAt=0,weatherError='';
function weatherLayout(){
  return doc.weather===true&&doc.layers.some(l=>/\{\{(la|chi)_(temp|sky|range)\}\}/.test(l.text))
}
function liveDoc(){
  if(!weatherLayout())return doc;
  const today=dayKey(),fresh={};
  for(const {id} of cities){
    const r=readings[id];
    if(r&&r.day===today)fresh[id]={...r,sky:r.sky+(r.stale?' (saved)':'')};
    else if(!checkedAt)fresh[id]={temp:'—',sky:'Loading…',range:''}
  }
  return {...doc,data:weatherData(doc.data,fresh)}
}
async function refreshWeather(auto=false){
  if(weatherBusy||!weatherLayout()||typeof fetch==='undefined')return;
  weatherBusy=true;$('refreshWeather').disabled=true;$('weatherStatus').textContent='Getting both forecasts…';
  try{
    const results=await Promise.allSettled(cities.map(readWeather)),failed=[];
    checkedAt=Date.now();
    results.forEach((result,i)=>{
      const {id,title}=cities[i];
      if(result.status==='fulfilled')readings[id]={...result.value,at:checkedAt};
      else {failed.push(title);if(readings[id])readings[id].stale=true}
    });
    weatherError=failed.length?'Couldn’t update '+failed.join(' and ')+'. Retry or check your internet connection.':'';
    $('weatherStatus').textContent=weatherError||'Daily forecast · High and low in °F · Pacific date';
    if(mode==='dashboard'&&weatherLayout()){
      draw();
      if(auto&&!failed.length)await dailySend()
    }
  }finally{weatherBusy=false;$('refreshWeather').disabled=false}
}
function freshForecast(){
  const today=dayKey();
  return cities.every(c=>readings[c.id]?.day===today)
}
async function dailySend(){
  if(!online||sending||drag||mode!=='dashboard'||!weatherLayout()||!$('weatherAuto').checked||sentDay===dayKey()||!freshForecast()||weatherError)return;
  await send(true)
}
function checkDay(){
  if(mode!=='dashboard'||!weatherLayout()||drag)return;
  if(!freshForecast()){
    if(!checkedAt||dayKey(new Date(checkedAt))!==dayKey()||Date.now()-checkedAt>=300000)refreshWeather(true);
    return
  }
  dailySend()
}
$('refreshWeather').onclick=()=>refreshWeather();
function weatherControls(){
  const enabled=weatherLayout();
  $('weatherPanel').hidden=!enabled;
  if(!enabled)$('weatherAuto').checked=false;
  else if(!freshForecast()&&(!checkedAt||dayKey(new Date(checkedAt))!==dayKey()))refreshWeather(true)
}
function draw(){
  const g=mode==='gallery',empty=g&&!photo;
  $('empty').hidden=!empty;$('export').disabled=empty;
  $('autoLabel').hidden=g||!weatherLayout();
  $('send').textContent=sending?'Sending…':!online?(profile?'Connect & send':'Choose pairing key'):empty?'Show original':'Send to badge';
  $('hint').textContent=g?(photo?'Drag to position your photo.':'Original artwork · Stored on the badge'):'Drag layers to arrange. Pull a corner to resize.';
  if(g&&photo)paintPhoto(ctx,photo,o);
  else if(g){ctx.fillStyle=WHITE;ctx.fillRect(0,0,W,H);if(profile?.art){const img=imageCache.get(profile.art);if(img){ctx.drawImage(img,0,0,W,H);$('empty').hidden=true}}}
  else drawLayout(ctx,liveDoc());
  const l=doc.layers[selected],h=$('handle');h.hidden=g||!l;
  if(!h.hidden)Object.assign(h.style,{left:100*l.x/W+'%',top:100*l.y/H+'%',width:100*l.w/W+'%',height:100*l.h/H+'%'});
}
function setMode(m){
  mode=m;
  for(const k of ['dashboard','gallery'])$(k).classList.toggle('active',m===k);
  $('modeTitle').textContent=m==='gallery'?'Gallery':'Dashboard';
  if(m==='dashboard')weatherControls();
  $('photo').hidden=m!=='gallery';$('design').hidden=m!=='dashboard';$('tune').hidden=!photo;draw()
}
function deleteLayer(){
  if(mode!=='dashboard'||!doc.layers[selected]||drag)return;
  historyPoint();doc.layers.splice(selected,1);selected=-1;commit()
}
$('deleteLayer').onclick=deleteLayer;
function fields(){
  $('deleteLayer').disabled=!doc.layers[selected];
  $('layers').replaceChildren(new Option('Select a layer…','-1'));
  doc.layers.forEach((l,i)=>$('layers').add(new Option((i+1)+' · '+l.type+(l.type==='text'?' / '+l.text.slice(0,26):''),i)));
  $('layers').value=selected;$('editor').replaceChildren();$('undo').disabled=!undo.length;
  const l=doc.layers[selected];if(!l)return;
  const row=()=>{let r=document.createElement('div');r.className='row';$('editor').append(r);return r};
  function field(container,key,label,choices,low,high){
    const wrapper=document.createElement('label');wrapper.textContent=label;
    const el=document.createElement(choices?'select':key==='text'?'textarea':'input');
    if(choices)for(const [k,v] of Object.entries(choices))el.add(new Option(v,k));
    else if(key!=='text'){el.type='number';el.min=low;el.max=high}
    el.value=l[key];el.id='prop-'+key;
    el.onfocus=()=>{pendingSave=false};
    el.oninput=()=>{
      if(!pendingSave){historyPoint();pendingSave=true}
      if(el.type==='number'&&el.value==='')return;
      l[key]=el.type==='number'?clamp(+el.value,low,high):key==='bold'?el.value==='true':el.value;draw()
    };
    el.onchange=()=>{pendingSave=false;el.value=l[key];persist();if(key==='text')$('layers').options[selected+1].textContent=(selected+1)+' · '+l.type+' / '+l.text.slice(0,26)};
    wrapper.append(el);container.append(wrapper)
  }
  if(['text','meter'].includes(l.type))field(row(),'text',l.type==='text'?'Text or {{field}}':'Value or {{field}}');
  if(l.type==='text'){
    let r=row();field(r,'font','Font',{Grotesk:'Grotesk',Editorial:'Editorial',Mono:'Mono'});field(r,'size','Size',null,1,1000);
    r=row();field(r,'bold','Weight',{false:'Regular',true:'Bold'});field(r,'align','Align',{left:'Left',center:'Center',right:'Right'});
  }
  if(l.type!=='image')field(row(),'color','Ink',{[BLACK]:'Ink black',[RED]:'Vermilion',[WHITE]:'Paper white'});
  let r=row();
  for(const [k,name,min,max] of [['x','X',-4000,W],['y','Y',-4000,H],['w','Width',1,4000],['h','Height',1,4000]])field(r,k,name,null,min,max);
  r=row();
  for(const [name,fn] of [['Back',()=>{doc.layers.unshift(doc.layers.splice(selected,1)[0]);selected=0}],['Front',()=>{doc.layers.push(doc.layers.splice(selected,1)[0]);selected=doc.layers.length-1}],['Copy',()=>{if(doc.layers.length<300){doc.layers.push({...l,x:l.x+10,y:l.y+10});selected=doc.layers.length-1}}]]){
    const b=document.createElement('button');b.textContent=name;b.onclick=()=>{historyPoint();fn();commit()};r.append(b)
  }
}
function commit(){weatherControls();fields();draw();persist()}
function add(type,props={}){
  if(doc.layers.length>=300)return notice('This canvas supports up to 300 layers.',true);
  historyPoint();doc.layers.push(layer(type,120,170,type==='circle'?150:330,type==='circle'?150:type==='meter'?28:80,{...props}));selected=doc.layers.length-1;commit()
}
$('tools').onclick=e=>{const type=e.target.dataset.add;if(type==='image')chooseFile('layer');else if(type)add(type)};
$('layers').onchange=()=>{selected=+$('layers').value;fields();draw()};
$('undo').onclick=()=>{if(undo.length){doc=undo.pop();selected=-1;commit()}};
$('clear').onclick=()=>{historyPoint();doc.layers=[];doc.weather=false;selected=-1;commit()};
$('sample').onclick=()=>{historyPoint();doc=demo();selected=-1;commit()};
$('gallery').onclick=()=>setMode('gallery');$('dashboard').onclick=()=>setMode('dashboard');
$('help').onclick=()=>$('guide').showModal();
$('save').onclick=()=>download('layout.json',JSON.stringify(doc,null,2),'application/json');
$('load').onclick=()=>$('json').click();
$('json').onchange=async e=>{
  try{
    const incoming=validate(JSON.parse(await e.target.files[0].text()));await assets(incoming);
    historyPoint();doc=incoming;selected=-1;commit()
  }catch(e){fail(e)}finally{e.target.value=''}
};
$('export').onclick=()=>$('exports').showModal();
$('png').onclick=()=>{screenCanvas.toBlob(blob=>download(mode+'.png',blob,'image/png'));$('exports').close()};
const currentFrame=()=>frame(ctx.getImageData(0,0,W,H).data);
$('binary').onclick=()=>{download(mode+'.ink',currentFrame());$('exports').close()};
function photoControls(){
  $('fit').value=o.fit;$('style').value=o.style;$('sliders').replaceChildren();
  for(const [name,key,min,max] of [['Zoom','zoom',25,400],['Exposure','exposure',-70,70],['Contrast','contrast',10,230],['Red ink','red',0,220]]){
    let label=document.createElement('label'),out=document.createElement('output'),input=document.createElement('input');
    label.textContent=name;input.type='range';input.min=min;input.max=max;input.value=out.value=o[key];
    input.oninput=()=>{o[key]=+input.value;out.value=o[key];draw()};
    label.append(out,input);$('sliders').append(label)
  }
}
function chooseFile(target){photoTarget=target;$('file').click()}
async function loadPhoto(file,target){
  if(!file)return;
  const url=URL.createObjectURL(file);
  try{
    const img=await decode(url);
    if(target==='layer'){
      const c=canvas();paintPhoto(c.getContext('2d'),img,{...defaults(),fit:'contain'});
      const src=c.toDataURL();imageCache.set(src,c);add('image',{src,x:0,y:0,w:W,h:H});
    }else{photo=img;o=defaults();photoControls();setMode('gallery')}
  }catch{notice('This image could not be decoded. Try a PNG or JPEG export from Preview.',true)}
  finally{URL.revokeObjectURL(url)}
}
$('file').onchange=e=>{loadPhoto(e.target.files[0],photoTarget);e.target.value=''};
$('choose').onclick=$('open').onclick=()=>chooseFile('gallery');
$('original').onclick=()=>{photo=null;setMode('gallery')};
$('resetPhoto').onclick=()=>{o=defaults();photoControls();draw()};
$('rotate').onclick=()=>{o.rotation=(o.rotation+90)%360;o.x=o.y=0;draw()};
for(const id of ['fit','style'])$(id).onchange=e=>{o[id]=e.target.value;draw()};
const surface=$('paper');
surface.ondragover=e=>e.preventDefault();
surface.ondrop=e=>{e.preventDefault();loadPhoto(e.dataTransfer.files[0],'gallery')};
function point(e){let b=surface.getBoundingClientRect();return [Math.round((e.clientX-b.left)*W/b.width),Math.round((e.clientY-b.top)*H/b.height)]}
surface.onpointerdown=e=>{
  if(e.button!==0||e.target.closest('button')||mode==='gallery'&&!photo)return;
  const [x,y]=point(e);let resize=e.target.parentElement===$('handle');
  if(mode==='dashboard'){
    if(!resize)selected=doc.layers.findLastIndex(l=>x>=l.x&&x<=l.x+l.w&&y>=l.y&&y<=l.y+l.h);
    fields();draw();if(selected<0)return;
  }
  surface.setPointerCapture(e.pointerId);
  drag={x,y,resize,before:{...(mode==='gallery'?o:doc.layers[selected])},dirty:false}
};
surface.onpointermove=e=>{
  if(!drag)return;const [x,y]=point(e),dx=x-drag.x,dy=y-drag.y,l=drag.before;
  if(!dx&&!dy&&!drag.dirty)return;
  if(!drag.dirty&&mode==='dashboard')historyPoint();
  drag.dirty=true;
  if(mode==='gallery'){o.x=l.x+100*dx/W;o.y=l.y+100*dy/H}
  else if(drag.resize)Object.assign(doc.layers[selected],{w:clamp(l.w+dx,1,4000),h:clamp(l.h+dy,1,4000)});
  else Object.assign(doc.layers[selected],{x:clamp(l.x+dx,1-l.w,W-1),y:clamp(l.y+dy,1-l.h,H-1)});
  draw()
};
surface.onpointercancel=surface.onpointerup=()=>{if(drag?.dirty&&mode==='dashboard')commit();drag=null};
document.addEventListener('keydown',e=>{
  if(mode!=='dashboard'||selected<0||drag||e.isComposing||e.target.isContentEditable||document.querySelector('dialog[open]'))return;
  if(e.target!==$('layers')&&e.target.matches('input,select,textarea'))return;
  if(e.key==='Delete'||e.key==='Backspace'){
    e.preventDefault();if(!e.repeat)deleteLayer();return
  }
  if(e.target===$('layers'))return;
  if(e.key==='Escape'){selected=-1;fields();draw();return}
  const directions={ArrowUp:[0,-1],ArrowDown:[0,1],ArrowRight:[1,0],ArrowLeft:[-1,0]};
  if(!Object.hasOwn(directions,e.key))return;
  e.preventDefault();historyPoint();const l=doc.layers[selected],d=directions[e.key],s=e.shiftKey?10:1;
  l.x=clamp(l.x+d[0]*s,1-l.w,W-1);l.y=clamp(l.y+d[1]*s,1-l.h,H-1);commit()
});
$('connect').onclick=()=>connectBadge(false);
async function connectBadge(andSend){
  if(sending)return;
  if(online){link.device.gatt.disconnect();return}
  if(!navigator.bluetooth)return notice('On iPhone open this page in Bluefy. On Android or desktop use Chrome with Bluetooth.',true);
  if(!profile){notice('Choose PRIVATE-Max-Ink-key.json from Files.');$('key').click();return}
  transferError='';notice('Select Max Ink in the Bluetooth picker…');
  $('send').disabled=$('connect').disabled=true;
  try{
    await link.connect(un64(profile.key),()=>{
      online=false;draw();$('connect').classList.remove('connected');$('connect').innerHTML='<span class="dot"></span>Connect';notice(transferError||'Disconnected.',!!transferError);$('weatherAuto').checked=false;$('auto').checked=false;
    });
    online=true;lastFrame='';$('connect').classList.add('connected');$('connect').innerHTML='<span class="dot"></span>Disconnect';draw();notice('Connected to Max Ink. Ready to send.');
    if(andSend)await send();
  }catch(e){notice(e.name==='NotFoundError'?'No badge selected. Check Bluetooth and power, then retry.':e.message,true)}
  finally{$('connect').disabled=false;$('send').disabled=sending}
};
$('key').onchange=async e=>{
  try{
    const p=JSON.parse(await e.target.files[0].text());
    if(p.type!=='max-ink-key-v1'||un64(p.key).length!==32)throw Error('Choose the private pairing JSON saved by the installer.');
    if(p.art&&/^data:image\/png;base64,[a-zA-Z0-9+/=]+$/.test(p.art))imageCache.set(p.art,await decode(p.art));
    profile=p;draw();notice('Key loaded for this session. Click Connect & send, then select Max Ink.');
  }catch(e){fail(e)}finally{e.target.value=''}
};
async function send(background=false){
  if(sending)return;
  if(!online){if(!background)return connectBadge(true);return}
  if((background||mode==='dashboard')&&weatherLayout()&&!freshForecast()){
    notice('Wait for weather data or click Refresh before sending.',true);return
  }
  sending=true;$('send').disabled=true;notice('Preparing the Bluetooth transfer…');draw();
  try{
    const kind=background||mode==='dashboard'?'D':photo?'G':'O';
    let bytes;
    if(background){const c=canvas(),cx=c.getContext('2d');drawLayout(cx,liveDoc());bytes=frame(cx.getImageData(0,0,W,H).data)}
    else bytes=kind==='O'?new Uint8Array():currentFrame();
    const sig=hex(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)));
    if(background&&sig===lastFrame){notice('Badge is up to date.');return}
    await link.send(kind,bytes,p=>{
      $('send').textContent='Sending '+p+'%';
      notice('Sending via Bluetooth · '+p+'%')
    });
    lastFrame=kind==='D'?sig:'';
    if(kind==='D'&&weatherLayout())sentDay=dayKey();
    notice('Received by the badge. Give the panel time to refresh.');
  }catch(e){transferError=e.message||'Transfer failed. Reconnect and retry.';$('auto').checked=false;profile=null;link.device?.gatt.disconnect();notice(transferError,true)}
  finally{sending=false;$('send').disabled=false;draw()}
}
$('send').onclick=()=>send();
$('weatherAuto').onchange=()=>{
  if(!$('weatherAuto').checked)return notice('Automatic weather updates off.');
  notice(online?'Daily updates enabled while connected with Dashboard open.':'Connect and send once to start daily updates.');
  checkDay();
};
function dataObject(s){const d=JSON.parse(s);if(!d||typeof d!=='object'||Array.isArray(d))throw Error('Use a JSON object.');return d}
$('dataBtn').onclick=()=>{$('values').value=JSON.stringify(doc.data,null,2);$('dataError').textContent='';$('dataDialog').showModal()};
$('apply').onclick=()=>{
  try{const d=dataObject($('values').value);historyPoint();doc.data=d;commit();$('dataDialog').close()}
  catch(e){$('dataError').textContent=e.message}
};
$('dataSave').onclick=()=>{try{download('events.json',JSON.stringify(dataObject($('values').value),null,2),'application/json')}catch(e){$('dataError').textContent=e.message}};
async function tick(){
  const handle=watchHandle;if(!handle)return;
  try{
    const data=dataObject(await (await handle.getFile()).text());
    if(handle!==watchHandle)return;
    doc.data=data;if(mode==='dashboard')draw();$('watchInfo').textContent='Watching '+handle.name+' · '+new Date().toLocaleTimeString();
    if(online&&$('auto').checked&&!weatherLayout())await send(true)
  }catch(e){$('watchInfo').textContent='File paused · '+e.message}
}
$('watch').onclick=async()=>{
  if(watchHandle){clearInterval(watchId);watchHandle=null;$('watchInfo').textContent='Stopped';$('watch').textContent='Choose JSON file';$('auto').checked=false;return}
  if(!window.showOpenFilePicker){$('dataError').textContent='File watching requires desktop Chrome.';return}
  try{
    [watchHandle]=await showOpenFilePicker({types:[{description:'JSON data',accept:{'application/json':['.json']}}]});
    $('watch').textContent='Stop watching';watchId=setInterval(tick,60000);await tick();$('values').value=JSON.stringify(doc.data,null,2)
  }catch(e){if(e.name!=='AbortError')$('dataError').textContent=e.message}
};
window.MaxInk={render:async(layout,values)=>{
  const d=validate({...layout,data:values??layout.data});await assets(d);
  if(d.weather&&typeof fetch!=='undefined'&&(!values?.la_temp||values.la_temp==='—')){
    const reports=await Promise.all(cities.map(readWeather));
    d.data=weatherData(d.data,{la:reports[0],chi:reports[1]})
  }
  const cx=canvas().getContext('2d');drawLayout(cx,d);return bytes64(frame(cx.getImageData(0,0,W,H).data))
}};
(async()=>{
  try{const saved=localStorage.getItem('max-ink.v1');if(saved){const d=validate(JSON.parse(saved));await assets(d);doc=d}}catch{notice('Opening the example layout.')}
  if(!doc.weather&&doc.layers.some(l=>l.text==='UP NEXT'||l.text==='{{headline}}')&&doc.data.headline==='Out of office.'&&doc.data.next==='Coffee with friends'){
    historyPoint();doc=demo();notice('Weather layout loaded. Undo restores your previous layout.')
  }
  fields();setMode('dashboard');
  if(typeof setInterval!=='undefined'){
    setInterval(checkDay,60000);
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)checkDay()})
  }
})();

if(typeof navigator!=='undefined'&&!navigator.bluetooth&&/iPhone|iPad|iPod/.test(navigator.userAgent)){
  $('phoneHelp').hidden=false;
  $('copyLink').onclick=async()=>{try{await navigator.clipboard.writeText(location.href);$('copyLink').textContent='Copied'}catch{notice('Copy the address from the browser bar.')}}
}
