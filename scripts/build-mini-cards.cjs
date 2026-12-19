'use strict';
// Maintenance command only. Clean checkouts consume the checked-in small portraits
// without external tools. The source digest catches an accidentally stale card.
require('./prepare-cup.cjs');
const fs = require('node:fs');
const crypto = require('node:crypto');
const path = require('node:path');
const {execFileSync} = require('node:child_process');
const {buildPlayerData} = require('../assets/competition');
const master = require('../data/players.json');
const root = path.resolve(__dirname,'..');
const result = {};
const full = new Set();
let size = 0;
function add(key) {
    if (!key || result[key] || full.has(key)) return;
    if (!/^assets\/(players|legends|cup26|staff)\/[^/\\]+\.(png|webp|jpg)$/i.test(key)) throw Error('Check card path '+key);
    const file = path.resolve(root,key);
    const bytes = execFileSync('ffmpeg',['-nostdin','-v','error','-i',file,'-frames:v','1','-vf',
      'scale=216:288:force_original_aspect_ratio=decrease:flags=lanczos',
      '-c:v','libwebp','-compression_level','6','-quality','74','-f','webp','pipe:1']);
    size += bytes.length;
    result[key] = {source:crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex'),image:bytes.toString('base64')};
}
for (const team of ['wings-8','zhiyin-8','legacy-11']) {
  const data = buildPlayerData(team,master);
  for (const player of data.starters.concat(data.bench)) {
    if (team!=='legacy-11') full.add(player.avatarAway);
    add(player.avatarHome);
    add(player.avatarAway);
  }
}
for (const player of [...master.alumni,...master.legends,master.coach,master.manager]){
  add(player.avatarHome);
  add(player.avatarAway);
}
fs.writeFileSync(path.join(root,'media/mini-kits.json'),JSON.stringify(result,null,2)+'\n');
console.log(Object.keys(result).length+' compact kit cards · '+Math.ceil(size/1024)+' KiB');
