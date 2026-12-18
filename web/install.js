const FW=/* FIRMWARE */{};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const hash=async b=>hex(new Uint8Array(await crypto.subtle.digest('SHA-256',b)));
function statusLine(msg,bad=false){$('log').textContent=msg;$('log').classList.toggle('bad',bad)}
class Serial {
  async start(){
    this.port=await navigator.serial.requestPort({filters:[{usbVendorId:0x303a,usbProductId:0x4001}]});
    await this.port.open({baudRate:115200,bufferSize:65536});
    try{await this.port.setSignals({dataTerminalReady:true,requestToSend:false})}catch{}
    this.reader=this.port.readable.getReader();this.writer=this.port.writable.getWriter();this.buf='';this.error=null;
    this.drain();
    await this.write('\x03');await sleep(600);await this.write('\x03');await sleep(200);
    await this.write('\x01');await this.until('raw REPL; CTRL-B to exit\r\n>',12000);this.ready=true;
  }
  async drain(){
    const dec=new TextDecoder();
    try{
      while(true){
        const {done,value}=await this.reader.read();if(done)break;
        this.buf+=dec.decode(value,{stream:true});if(this.buf.length>32000000)throw Error('USB reply too large.');
        this.wake?.()
      }
    }catch(e){this.error=e}finally{this.error??=Error('USB disconnected.');this.wake?.()}
  }
  async until(end,timeout=15000){
    const finish=Date.now()+timeout;
    for(;;){
      const pos=this.buf.indexOf(end);
      if(pos!==-1){const part=this.buf.slice(0,pos);this.buf=this.buf.slice(pos+end.length);return part}
      if(this.error)throw this.error;
      if(Date.now()>finish){this.ready=false;throw Error('No USB reply. Check the cable and reset the badge.')}
      await new Promise(resolve=>{const id=setTimeout(resolve,200);this.wake=()=>{clearTimeout(id);resolve()}});
      this.wake=null;
    }
  }
  async write(s){
    const data=utf.encode(s);
    for(let i=0;i<data.length;i+=128){
      await this.writer.write(data.slice(i,i+128));if(i+128<data.length)await sleep(5)
    }
  }
  async run(code){
    if(!this.ready)throw Error('Serial console unavailable.');
    await this.write(code+'\x04');
    if((await this.until('OK')).trim())throw Error('Unexpected USB prompt.');
    const output=await this.until('\x04',90000),err=await this.until('\x04>');
    if(err.trim())throw Error('Badge · '+err.trim().split('\n').at(-1));
    return output.trim()
  }
  async finish(reset=true){
    try{if(this.ready&&reset){await this.write('import machine;machine.reset()\x04');await sleep(400)}}catch{}
    this.ready=false;
    try{await this.reader.cancel()}catch{}
    this.reader?.releaseLock();this.writer?.releaseLock();try{await this.port.close()}catch{}
  }
}
const probe=`import os,sys,json,hashlib,binascii,bluetooth,gc
def _list(d):
 for n in os.listdir(d):
  p=d.rstrip('/')+'/'+n
  s=os.stat(p)
  if s[0]&0x4000:
   print(json.dumps([p+'/',0]))
   _list(p)
  else: print(json.dumps([p,s[6]]))
def _digest(p,show=False):
 h=hashlib.sha256()
 with open(p,'rb') as f:
  while True:
   b=f.read(768)
   if not b: break
   h.update(b)
   if show: print(binascii.b2a_base64(b).strip().decode())
 print('SHA='+binascii.hexlify(h.digest()).decode())
def _part(p,b,mode):
 b=binascii.a2b_base64(b)
 with open(p,mode) as f:
  if f.write(b)!=len(b): raise OSError('Short write')
def _check(p):
 with open(p) as f: compile(f.read(),p,'exec')
 gc.collect()
def _swap():
 os.rename('/main.py','/maxink/hackaday.py')
 try:
  os.rename('/maxink/start.py','/main.py')
 except:
  os.rename('/maxink/hackaday.py','/main.py')
  raise
_list('/')
`;
const usb=new Serial(),key=crypto.getRandomValues(new Uint8Array(32));
let files={},dirs=[],images=[],choice='',backupVerified=false,paired=false,opened=false,working=false,staging=false;
const literal=s=>JSON.stringify(s).replace(/[^\x20-\x7e]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'));
function buttons(){
  $('cancel').disabled=working||!opened||staging;
  $('backup').disabled=working||!opened||backupVerified;
  $('pair').disabled=working||!backupVerified||!choice||paired;
  $('approve').disabled=working||!paired;
  $('activate').disabled=working||!paired||!$('approve').checked;
  for(const el of $('tiles').children)el.disabled=working||!backupVerified||paired;
}
async function readFile(path,length){
  const lines=(await usb.run('_digest('+literal(path)+',True)')).split(/\r?\n/),sum=lines.pop();
  const data=lines.join(''),bytes=un64(data),sha=await hash(bytes);
  if(bytes.length!==length||sum!=='SHA='+sha)throw Error('Verification failed on '+path);
  files[path]={sha,data}
}
async function scanBadge(){
  if(!navigator.serial||!window.showSaveFilePicker||!crypto.subtle)throw Error('Open this file in desktop Chrome.');
  files={};dirs=[];images=[];choice='';$('tiles').replaceChildren();
  await usb.start();
  statusLine('Checking the filesystem…');
  const all=(await usb.run(probe)).split(/\r?\n/).map(s=>JSON.parse(s));
  const list=[];
  for(const [path,n] of all){
    if(!path.startsWith('/')||path.includes('..')||/[\x00-\x1f\\]/.test(path)||!Number.isSafeInteger(n)||n<0)throw Error('Unexpected file entry.');
    if(path.endsWith('/'))dirs.push(path);else list.push([path,n])
  }
  if(all.some(([p])=>p==='/maxink/'||p==='/maxink'))throw Error('A /maxink directory or file already exists. No files overwritten.');
  const main=list.find(([p])=>p==='/main.py');images=list.map(a=>a[0]).filter(p=>/^\/data\/gallery\/\d{3}\.png$/.test(p)).sort();
  if(!main||!images.length)throw Error('This is not the supported Billboard filesystem.');
  await readFile(...main);
  const src=atob(files['/main.py'].data);
  if(!src.includes('lib.app_switcher')||!src.includes('lib.epd'))throw Error('Unrecognized original launcher.');
  if(await usb.run("print(hasattr(sys.modules.get('lib.epd'), 'display'))")==='True'){
    const lengths=await usb.run("ed=sys.modules['lib.epd'].display;print(len(ed._framebuffer_black),len(ed._framebuffer_red))");
    if(lengths!=='80640 80640')throw Error('Unexpected display buffers. No changes made.');
  }
  const flags=await usb.run("print(sys.platform,hasattr(bluetooth.BLE(),'gatts_set_buffer'),hasattr(os,'urandom'))");
  if(flags!=='esp32 True True')throw Error('The installed runtime lacks the expected Bluetooth support.');
  for(let i=0;i<list.length;i++){
    const [p,n]=list[i];if(p==='/main.py')continue;
    statusLine('Reading and checking file '+(i+1)+' of '+list.length+' · '+p);await readFile(p,n)
  }
  for(const path of images){
    const item=document.createElement('button'),img=document.createElement('img');
    img.src='data:image/png;base64,'+files[path].data;img.alt=path;item.append(img,document.createTextNode(path.split('/').at(-1)));
    item.onclick=()=>{choice=path;for(const el of $('tiles').children)el.classList.toggle('selected',el===item);$('pickLabel').textContent='Selected '+path;buttons()};
    $('tiles').append(item)
  }
  opened=true;$('pickLabel').textContent='Save the backup first, then choose the hands.';
  statusLine(list.length+' files checked. Save your backup to continue.')
}
async function privateSave(name,object){
  const handle=await showSaveFilePicker({suggestedName:name,types:[{description:'Private JSON',accept:{'application/json':['.json']}}]});
  const data=utf.encode(JSON.stringify(object)),writer=await handle.createWritable();
  await writer.write(data);await writer.close();
  const copy=await (await handle.getFile()).arrayBuffer();
  if(await hash(data)!==await hash(copy))throw Error('The saved file could not be verified.');
  return handle
}
async function upload(name,data){
  const path=literal('/maxink/'+name);
  for(let start=0;start<data.length;start+=1536){
    statusLine('Staging '+name+' · '+Math.floor(start*100/data.length)+'%');
    await usb.run('_part('+path+',b"'+bytes64(data.slice(start,start+1536))+'","'+(start?'ab':'wb')+'")')
  }
  if(await usb.run('_digest('+path+')')!=='SHA='+await hash(data))throw Error('Read-back mismatch on '+name)
}
async function install(){
  if(!choice||!backupVerified||!paired||!$('approve').checked||!opened)throw Error('Setup incomplete.');
  if(await usb.run("_digest('/main.py')")!=='SHA='+files['/main.py'].sha)throw Error('Startup changed since backup.');
  if(await usb.run('_digest('+literal(choice)+')')!=='SHA='+files[choice].sha)throw Error('Artwork changed since backup.');
  const c=canvas().getContext('2d');drawLayout(c,demo());
  const payload={'gift.py':utf.encode(FW.gift),'start.py':utf.encode(FW.launch),'stock.sha':utf.encode(files['/main.py'].sha),'gift.sha':utf.encode(await hash(utf.encode(FW.launch))),'key':key,'original':utf.encode(choice),'dashboard.ink':frame(c.getImageData(0,0,W,H).data)};
  const free=Number(await usb.run("v=os.statvfs('/');print(v[0]*v[3])"));
  if(!Number.isFinite(free)||free<650000)throw Error('Less than 650 KB is free. Original files left intact.');
  await usb.run("os.mkdir('/maxink')");staging=true;
  for(const [name,bytes] of Object.entries(payload))await upload(name,bytes);
  await usb.run("_check('/maxink/gift.py');_check('/maxink/start.py')");
  statusLine('Verified files. Switching startup…');
  await usb.run('_swap()');
  if(await usb.run("_digest('/maxink/hackaday.py')")!=='SHA='+files['/main.py'].sha)throw Error('Verify the original with the backup before restarting.');
  opened=false;await usb.finish();
  statusLine('Activated. Wait for the original artwork to finish refreshing. Try Menu + for Dashboard and Menu − for Gallery. Tap reset once if needed.')
}
let backupHandle;
function action(id,fn){
  $(id).onclick=async()=>{
    if(working)return;
    working=true;buttons();
    try{await fn()}
    catch(e){
      if(e.name==='AbortError'){statusLine('Cancelled. You can try again.');return}
      statusLine(e.message+(staging?' · Staging stopped. Keep the backup and follow Recovery in the README.':'') ,true);
      if(id==='read'||staging){opened=false;await usb.finish(!staging)}
    }finally{working=false;buttons();if(staging||!opened&&id==='cancel')for(const el of document.querySelectorAll('button,input'))el.disabled=true}
  }
}
action('read',async()=>{$('read').disabled=true;try{await scanBadge()}finally{if(!opened)$('read').disabled=false}});
action('backup',async()=>{
  backupHandle=await privateSave('PRIVATE-supercon-backup.json',{type:'billboard-v1',dirs,files});
  backupVerified=true;statusLine('Backup verified. Select the artwork below.');$('pickLabel').textContent='Choose the two-hands print.'
});
action('pair',async()=>{
  const profile={type:'max-ink-key-v1',key:bytes64(key),art:'data:image/png;base64,'+files[choice].data};
  const h=await showSaveFilePicker({suggestedName:'PRIVATE-Max-Ink-key.json',types:[{description:'Private pairing file',accept:{'application/json':['.json']}}]});
  if(await h.isSameEntry(backupHandle))throw Error('Choose a separate file. The backup must be kept.');
  const writer=await h.createWritable();await writer.write(JSON.stringify(profile));await writer.close();
  if(await (await h.getFile()).text()!==JSON.stringify(profile))throw Error('Pairing file failed verification.');
  paired=true;statusLine('Key saved. Check the selection and confirm activation.')
});
action('cancel',async()=>{opened=false;await usb.finish();statusLine('Restarted. No files changed. Reload this page to try again.')});
action('activate',install);
$('approve').onchange=buttons;
window.addEventListener('beforeunload',e=>{if(opened||working){e.preventDefault();e.returnValue=''}});
