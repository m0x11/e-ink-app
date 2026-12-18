const uuid=n=>'771ec80'+n+'-88af-4903-9747-07bc2dd9c61c';
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function packet(key,nonce,mode,body){
  const cryptoKey=await crypto.subtle.importKey('raw',key,{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const input=new Uint8Array(nonce.length+1+body.length);input.set(nonce);
  input[nonce.length]=mode.charCodeAt(0);input.set(body,nonce.length+1);
  const mac=new Uint8Array(await crypto.subtle.sign('HMAC',cryptoKey,input));
  const output=new Uint8Array(body.length+33);output.set(input.subarray(nonce.length));output.set(mac,1+body.length);return output;
}
class Link {
  async connect(key,onClose){
    const device=await navigator.bluetooth.requestDevice({filters:[{services:[uuid(1)]},{namePrefix:'Max Ink'}],optionalServices:[uuid(1)]});
    this.device=device;this.key=key;
    device.addEventListener('gattserverdisconnected',()=>{if(device===this.device){this.device=null;onClose()}},{once:true});
    try{
      const server=await device.gatt.connect();
      const service=await server.getPrimaryService(uuid(1));
      this.rx=await service.getCharacteristic(uuid(2));this.status=await service.getCharacteristic(uuid(3));
    }catch(e){device.gatt.disconnect();throw e}
  }
  async read(){
    const v=await this.status.readValue(),bytes=new Uint8Array(v.buffer,v.byteOffset,v.byteLength);
    return [String.fromCharCode(bytes[0]),bytes.slice(1)]
  }
  async send(mode,body,progress){
    const [state,nonce]=await this.read();
    if(nonce.length!==12||!'RKEF'.includes(state))throw Error('Reconnect the badge to start a new transfer.');
    const bytes=await packet(this.key,nonce,mode,body);
    let pos=0,step=typeof navigator!=='undefined'&&/iPhone|iPad|iPod/.test(navigator.userAgent)?160:180;
    while(pos<bytes.length){
      for(let block=0;block<8&&pos<bytes.length;block++){
        const part=bytes.slice(pos,pos+step);
        try{if(this.rx.writeValueWithResponse)await this.rx.writeValueWithResponse(part);else await this.rx.writeValue(part)}
        catch(e){if(pos===0&&step>20){step=20;continue}throw e}
        pos+=part.length;
      }
      let ok=false;
      for(let attempt=0;attempt<120;attempt++){
        const [code,rest]=await this.read();
        if(code==='P'&&Number(new TextDecoder().decode(rest))===pos&&pos<bytes.length){ok=true;break}
        if(code!=='P'&&hex(rest)!==hex(nonce)){
          if(code==='K'&&pos===bytes.length){ok=true;break}
          if(code==='F')throw Error('The badge could not save this print. Check free space.');
          throw Error('Badge rejected the transfer. Check the pairing file.');
        }
        await delay(70);
      }
      if(!ok)throw Error('Transfer timed out. Reconnect and retry.');
      progress(Math.round(pos*100/bytes.length));
    }
  }
}
