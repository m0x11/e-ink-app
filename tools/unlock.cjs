// Node 18+. Encrypted file format: 16-byte salt | 12-byte IV | ciphertext | 16-byte GCM tag.
const fs = require('node:fs');
const crypto = require('node:crypto');
const path = require('node:path');

function derive(password, salt) {
  return crypto.scryptSync(password.trim(), salt, 32, {N:65536, r:8, p:1, maxmem:128*1024*1024});
}
function unlock(data, password) {
  const key = derive(password, data.subarray(0,16));
  const cipher = crypto.createDecipheriv('aes-256-gcm', key, data.subarray(16,28));
  cipher.setAuthTag(data.subarray(-16));
  return Buffer.concat([cipher.update(data.subarray(28,-16)), cipher.final()]);
}
module.exports = {derive, unlock};
if (require.main === module) {
  const [passwordFile, destination] = process.argv.slice(2);
  if (!passwordFile || !destination) throw Error('Pass a password file and a new output directory.');
  const password = fs.readFileSync(passwordFile,'utf8');
  const names = ['PRIVATE-supercon-backup.json', 'PRIVATE-Max-Ink-key.json'];
  const contents = names.map(name => unlock(fs.readFileSync(path.join(__dirname,'../backups',name+'.enc')),password));
  fs.mkdirSync(destination, {mode:0o700});
  names.forEach((name,i)=>fs.writeFileSync(path.join(destination,name),contents[i],{flag:'wx',mode:0o600}));
  console.log('Authenticated and restored both private files.');
}
