'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const vm = require('node:vm');
const {createHash} = require('node:crypto');
const root = path.join(__dirname,'..');
const read = name => fs.readFileSync(path.join(root,name),'utf8');
const master = require('../data/players.json');
const competition = require('../assets/competition.js');

function sourceContext(fetch) {
  const window = {};
  const location = {protocol:'https:'};
  const Image = class { async decode() {} };
  const context = vm.createContext({window, location, Image, fetch, Blob, atob, URL});
  for (const script of ['media/pages/portraits.js','media/pages-originals.js']) {
    assert.ok(read('index.html').replace(/\?source=\d+/g,'').includes('src="./'+script+'" data-source-only'));
    vm.runInContext(read(script),context);
  }
  return window;
}
test('a source-only site has real portable thumbnails for both teams, staff and all four posters', () => {
  const previews=sourceContext().LAOHE_PORTRAIT_PREVIEWS;
  const needed = [master.cupFinal.coach,...master.cupFinal.posters.map(p=>p.src)];
  for(const p of master.alumni) {
    needed.push(...[p.avatar,p.avatarHome,p.avatarAway,...(p.photos || []).map(photo=>photo.src)].filter(Boolean));
  }
  for (const team of ['wings-8','zhiyin-8']) {
    const data = competition.buildPlayerData(team,master);
    for (const player of data.starters.concat(data.bench)) {
      needed.push(player.avatarAway);
      if(player.avatarHome) needed.push(player.avatarHome);
    }
  }
  for (const src of needed) assert.ok(previews[src],src);
  for (const [original,tile] of Object.entries(previews)) {
    assert.match(tile,/^media\/pages\/[0-9a-f]{16}\.svg$/);
    const svg = read(tile);
    assert.doesNotMatch(svg, /<script|onload=|<foreignObject/i);
    const bytes = Buffer.from(svg.match(/xlink:href="data:image\/webp;base64,([A-Za-z0-9+/=]+)"/)[1],'base64');
    assert.equal(bytes.toString('ascii',8,12),'WEBP',original);
    assert.equal(bytes.readUInt32LE(4)+8,bytes.length,original);
    assert.equal(tile, 'media/pages/'+createHash('sha256').update(bytes).digest('hex').slice(0,16)+'.svg');
  }
});
test('unbuilt Pages loads each original just once, preserving the exact download and export bytes',async () => {
  let reads=0;
  const photos=sourceContext(async url => {
    reads++;
    assert.match(url,/^\.\/media\/cup26\/(?:(?:blue|red)-\d+|legacy-\d+-(?:home|away)|final-\d+|coach|memory-\d+-(?:away|home|front|side))\.webp\.b64$/);
    return {ok:true,text:async()=>read(url)};
  }).LaoheSourcePhotos;
  const list=fs.readdirSync(path.join(root,'media/cup26')).filter(n=>n.endsWith('.b64'));
  for(const file of list) {
    const src='assets/cup26/'+file.slice(0,-4);
    const job=photos.load(src);
    assert.equal(job,photos.load(src));
    const item=await job;
    const bytes=fs.readFileSync(path.join(root,src));
    assert.deepEqual(Buffer.from(item.dataUrl.split(',')[1],'base64'),bytes);
    assert.deepEqual(Buffer.from(await (await fetch(item.url)).arrayBuffer()),bytes);
    URL.revokeObjectURL(item.url);
  }
  assert.equal(reads,42);
  for(const other of ['assets/players/20.png','assets/cup26/../x.webp','https://example.com/photo','cloud://saved/photo','']) {
    assert.equal(photos.matches(other),false);
  }
});
test('scorecard export reads the embedded WebP of all 92 source-only shootout thumbnails, never remote markup',async()=>{
  const cards=require('../assets/penalty').allPlayers(competition,master);
  let count=0;
  const source=sourceContext(async (path,opts)=>{
    count++;
    assert.match(path,/^\.\/media\/pages\/[0-9a-f]{16}\.svg$/);
    assert.equal(opts.redirect,'error');
    return {ok:true,text:async()=>read(path)};
  });
  for(const p of cards)for(const src of [p.src,p.home]){
    const tile=source.LAOHE_PORTRAIT_PREVIEWS[src];
    const url=await source.LaoheSourcePhotos.preview(tile);
    assert.match(url,/^data:image\/webp;base64,/);
    const bytes=Buffer.from(url.split(',')[1],'base64');
    assert.equal(createHash('sha256').update(bytes).digest('hex').slice(0,16),tile.slice(-20,-4));
  }
  for(const src of [null,{},'https://example.com/abc.svg','media/pages/../../art.svg',
    'media/pages/0000000000000000.svg?other','data:image/svg+xml,x']){
    await assert.rejects(source.LaoheSourcePhotos.preview(src),/Unknown preview/);
  }
  assert.equal(count,92);
  const broken=sourceContext(async()=>({ok:true,text:async()=>'<svg><image xlink:href="https://example.com/evil" /></svg>'}));
  await assert.rejects(broken.LaoheSourcePhotos.preview('media/pages/0000000000000000.svg'),/Invalid preview/);
});
test('an interrupted or invalid original may be retried, without caching the error',async()=>{
  let count=0;
  const photos=sourceContext(async url=>({ok:++count!==1,text:async()=>count===2?'not an image':read(url)})).LaoheSourcePhotos;
  const src='assets/cup26/blue-17.webp';
  await assert.rejects(photos.load(src),/HTTP/);
  await assert.rejects(photos.load(src),/Unexpected artwork/);
  const item=await photos.load(src);
  assert.equal(count,3);
  URL.revokeObjectURL(item.url);
});
