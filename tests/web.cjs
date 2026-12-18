// Dependency-free checks of the shipped single-file app and installer.
const vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const read=p=>fs.readFileSync(p,'utf8');
const script=html=>[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(x=>x[1]).join('\n');
function environment(path){
  const html=read(path),els={},drawn=[];
  class Element {
    constructor(){this.children=[];this.style={};this.dataset={};this.options=this.children;this.classList={toggle(){},add(){},remove(){}}}
    getContext(){return {save(){},restore(){},fillRect(){},beginPath(){},rect(){},clip(){},ellipse(){},fill(){},fillText(s){drawn.push(s)},strokeRect(){},getImageData(){return {data:new Uint8ClampedArray(960*672*4).fill(255)}},putImageData(){}}}
    append(...e){this.children.push(...e)}
    add(e){this.append(e)}
    replaceChildren(){this.children.length=0}
    close(){}
    showModal(){}
  }
  for(const [,id] of html.matchAll(/ id="([^"]+)"/g))els[id]=new Element();
  const document={getElementById:id=>{assert.ok(els[id],id);return els[id]},createElement:()=>new Element(),addEventListener(name,fn){this[name]=fn},querySelector:()=>null,querySelectorAll:()=>[],createTextNode:s=>s};
  const sandbox={window:{addEventListener(){}},document,Option:Element,crypto:crypto.webcrypto,TextEncoder,TextDecoder,atob,btoa,console,setTimeout,clearTimeout,localStorage:{getItem(){},setItem(){}},Uint8Array,Uint8ClampedArray,assert};
  const c=vm.createContext(sandbox);
  const run=s=>vm.runInContext(s,c);
  run(script(html));return {els,drawn,run,sandbox}
}
(async()=>{
  const {run,els,drawn,sandbox}=environment('docs/index.html');
  assert.ok(drawn.includes('Downtown LA')&&drawn.includes('Chicago'));
  assert.equal(els.autoLabel.hidden,false);
  let picked=false;els.key.click=()=>{picked=true};sandbox.navigator={bluetooth:{}};
  await els.send.onclick();assert.equal(picked,true);
  els.gallery.onclick();assert.equal(els.autoLabel.hidden,true);assert.equal(els.empty.hidden,false);els.dashboard.onclick();
  els.tools.onclick({target:{dataset:{add:'text'}}});assert.equal(run('doc.layers.length'),14);
  els.undo.onclick();assert.equal(run('doc.layers.length'),13);
  for(const key of ['Delete','Backspace','button']){
    els.layers.value='2';els.layers.onchange();
    assert.equal(els.deleteLayer.disabled,false);
    const press=editing=>sandbox.document.keydown({key,target:{matches:()=>editing},preventDefault(){}});
    press(true);assert.equal(run('doc.layers.length'),13);
    if(key==='button')els.deleteLayer.onclick();else press(false);
    assert.equal(run('doc.layers.length'),12);assert.equal(els.deleteLayer.disabled,true);
    els.undo.onclick();assert.equal(run('doc.layers.length'),13);
  }
  run(`
    const stamp=new Date('2026-12-18T07:30:00Z');
    assert.match(localStamp(stamp,cities[0].zone),/DEC 17$/);
    assert.match(localStamp(stamp,cities[1].zone),/DEC 17$/);
    assert.throws(()=>formatReading({current:{temperature_2m:null},daily:{}}));
    assert.equal(condition(71),'Snow');
  `);
  sandbox.URLSearchParams=URLSearchParams;sandbox.AbortSignal=AbortSignal;
  sandbox.fetch=async url=>({ok:true,json:async()=>({daily_units:{temperature_2m_max:'°F'},daily:{time:[run('dayKey()')],weather_code:[2],temperature_2m_max:[url.includes('34.0505')?68.4:19.7],temperature_2m_min:[15]}})});
  await run('refreshWeather()');assert.ok(drawn.includes('68°')&&drawn.includes('20°'));
  await run(`(async()=>{
    profile={key:bytes64(new Uint8Array(32))};
    let sent=0;link.connect=async()=>{};
    link.send=async(kind,bytes,progress)=>{assert.equal(kind,'D');assert.equal(bytes.length,161280);progress(64);sent++};
    await $('send').onclick();assert.equal(sent,1);
    $('weatherAuto').checked=true;lastFrame='';await refreshWeather(true);assert.equal(sent,1);sentDay='yesterday';await refreshWeather(true);assert.equal(sent,2);
    await refreshWeather(true);assert.equal(sent,2);
  })()`);
  sandbox.fetch=async()=>{throw Error('offline')};await run('refreshWeather()');
  assert.ok(drawn.includes('Partly cloudy (saved)'));
  delete sandbox.fetch;
  run("doc={version:1,layers:[layer('text',0,0,300,80,{text:'{{next}}'})],data:{}}");
  els.values.value='{"next":"Train","progress":25}';els.apply.onclick();assert.ok(drawn.includes('Train'));
  const art=await sandbox.window.MaxInk.render(run('doc'),{next:'Airport'});assert.equal(Buffer.from(art,'base64').length,161280);assert.ok(drawn.includes('Airport'));
  run(`
    for(const style of ['diffuse','ordered','dots','flat']){
      const d=new Uint8Array([0,0,0,255,255,0,0,255,255,255,255,255]);
      quantize(d,3,1,{style});assert.equal(d[0],20);assert.equal(d[4],206);assert.equal(d[8],255)
    }
    const d=new Uint8Array(W*H*4).fill(255);
    d.set([20,20,20,255,206,35,38,255]);d.set([20,20,20,255],d.length-4);
    const f=frame(d);assert.equal(f[0],128);assert.equal(f[PLANE],64);assert.equal(f[PLANE-1],1);
    assert.equal(f.length,161280);
    assert.throws(()=>validate({...demo(),layers:[{type:'image',src:'https://example.org'}]}))
  `);
  const v=await run("packet(new Uint8Array(32),new Uint8Array(12),'D',Uint8Array.of(1,2))");
  const expected=crypto.createHmac('sha256',Buffer.alloc(32)).update(Buffer.alloc(12)).update(Buffer.from([68,1,2])).digest();
  assert.deepEqual(Buffer.from(v.slice(3)),expected);
  await run(`(async()=>{
    const t=new Link();t.key=new Uint8Array(32);
    let received=0;
    t.read=async()=>received===0?['R',new Uint8Array(12)]:received===161313?['K',new Uint8Array(12).fill(2)]:['P',utf.encode(String(received))];
    t.rx={writeValueWithResponse:async b=>{received+=b.length}};
    await t.send('D',new Uint8Array(161280),()=>{});assert.equal(received,161313)
  })()`);
  const inst=environment('build/Install.html');
  assert.equal(inst.run('FW.gift'),read('firmware/gift.py'));assert.equal(inst.run('FW.launch'),read('firmware/main.py'));
  const test=inst.run(`(async()=>{
    let calls=[],store={};
    usb.run=async s=>{
      calls.push(s);
      if(s.startsWith('_digest('))return 'SHA='+await hash(store[JSON.parse(s.slice(8,-1).replaceAll("'",'"'))]);
      if(s.startsWith('v='))return '2000000';
      if(s.startsWith('_part(')){
        const [p,b,m]=JSON.parse('['+s.slice(6,-1).replace(',b"',',"')+']');
        store[p]=Uint8Array.from([...(m==='ab'?store[p]:[]),...un64(b)]);
      }
      if(s==='_swap()')store['/maxink/hackaday.py']=store['/main.py'];
      return ''
    };
    usb.finish=async()=>{};
    await assert.rejects(install());assert.equal(calls.length,0);
    choice='/data/gallery/008.png';backupVerified=paired=opened=$('approve').checked=true;
    for(const p of ['/main.py',choice]){store[p]=utf.encode(p);files[p]={sha:await hash(store[p])}}
    await install();assert.equal(store['/maxink/dashboard.ink'].length,161280);
    assert.equal(new TextDecoder().decode(store['/maxink/original']),choice);
    assert.equal(calls.filter(x=>x==='_swap()').length,1);
    assert.ok(calls.findIndex(s=>s.startsWith('_check('))<calls.indexOf('_swap()'));
  })()`);
  await test;console.log('Web app, palette, frame order, BLE signature, chunking, installer gates and file checks passed.')
})().catch(e=>{console.error(e);process.exitCode=1});
