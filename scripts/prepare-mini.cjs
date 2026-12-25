'use strict';
// Build from the same public roster, thumbnails and game as the website.
// No production snapshots, invites, login material or CMS export in this package.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { profiles, buildPlayerData } = require('../assets/competition');
const master = require('../data/players.json');
const root = fs.realpathSync(path.resolve(__dirname,'..'));
const read = file => fs.readFileSync(path.join(root,file),'utf8');
const write = (rel,content) => {
  const file = path.resolve(root,rel);
  if (!file.startsWith(root+path.sep)) throw Error('Unsafe destination');
  const dir = path.dirname(file);
  fs.mkdirSync(dir,{recursive:true});
  if (dir !== fs.realpathSync(dir) || fs.existsSync(file) && fs.lstatSync(file).isSymbolicLink()) throw Error('Unexpected link');
  if (!fs.existsSync(file) || !fs.readFileSync(file).equals(Buffer.from(content))) fs.writeFileSync(file,content);
};
const source = JSON.parse(read('media/pages/portraits.js').match(/LAOHE_PORTRAIT_PREVIEWS = ([^;]+);/)[1]);
const {encodeCards,checkPortrait,staleCards} = require('./mini-photos.cjs');
const previews = new Map();
const compact = JSON.parse(read('media/mini-kits.json'));
const sha = bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
function picture(url) {
  if (!url) return '';
  if (previews.has(url)) return url;
  if (compact[url]) {
    const item = compact[url];
    if (!/^assets\/(players|legends|cup26|staff)\/[^/\\]+\.(png|webp|jpg)$/i.test(url) ||
        item.source!==sha(fs.readFileSync(path.join(root,url)))) throw Error('Refresh the card using npm run build:mini-cards · '+url);
    const data = Buffer.from(item.image,'base64');
    if (data.toString('ascii',0,4)!=='RIFF' || data.toString('ascii',8,12)!=='WEBP' || data.readUInt32LE(4)+8!==data.length) throw Error('Invalid compact card');
    previews.set(url,data);
  } else {
    const svg = source[url];
    if (!svg || !/^media\/pages\/[0-9a-f]{16}\.svg$/.test(svg)) throw Error('Missing public preview: '+url);
    const cleaned = read(svg).match(/data:image\/webp;base64,([a-zA-Z0-9+/=]+)"/);
    if (!cleaned) throw Error('Missing thumbnail');
    const data = Buffer.from(cleaned[1],'base64');
    if (data.toString('ascii',8,12)!=='WEBP' || !sha(data).startsWith(path.basename(svg,'.svg'))) {
      throw Error('Unexpected thumbnail contents');
    }
    previews.set(url,data);
  }
  return url;
}
const kits = p=>({home:picture(p.avatarHome),cover:picture(p.avatarAway),jersey:!!p.jerseyCard});
const archive = master.alumni.map(person=>{
  const originals = person.photos || (person.avatar?[{src:person.avatar,label:'校园旧照'}]:[]);
  const art = [{src:person.avatarHome,label:originals.length?'主场纪念卡':'主场旧卡'},
    {src:person.avatarAway,label:originals.length?'客场纪念卡':'客场旧卡'}];
  const pages = [...originals,...art].filter(p=>!!p.src);
  return {num:Number(person.num),name:person.name,caption:person.caption,...kits(person),
    status:person.status==='exchange'?'交流中':'已毕业',
    pictures:pages.map(p=>picture(p.src)),labels:pages.map(p=>p.label)};
});
if (archive.some(p=>!p.pictures.length)) throw Error('Incomplete archive');
const teams = {};
for (const [team,profile] of Object.entries(profiles)) {
  const data = buildPlayerData(team,master);
  function player(p) {
    const pair = kits(p);
    if ((!pair.cover || !pair.home) && team!=='legacy-11') throw Error('Missing cup thumbnail');
    return { num:Number(p.num),name:p.name,pos:p.pos||'',role:p.role||'',captain:!!p.captain,...pair };
  }
  teams[team] = {
    key:team, title:team==='legacy-11'?'十一人制':profile.name, doc:profile.docId,
    formation:profile.defaultFormation, starters:data.starters.map(player), bench:data.bench.map(player),
    staff:[data.coach,data.manager].filter(p=>p&&p.name&&p.show!==false).map(p=>({name:p.name,role:p.role||p.posLabel||'', ...kits(p)}))
  };
}
const legends = master.legends.map(p=>({name:p.name,num:Number(p.num),role:'绝版人物',...kits(p)}));
// Encode once per distinct public source. Only JPEG paths go into the client.
const urls = [...previews.keys()];
const encoded = encodeCards([...previews.values()]);
const paths = new Map(urls.map((url,i)=>[url,'/'+encoded[i].file]));
const cards = new Set(encoded.map(record=>record.file));
const stale = staleCards(path.join(root,'miniprogram'),cards);
for (const {file,bytes} of encoded) write('miniprogram/'+file,bytes);
for (const person of [...archive,...legends,...Object.values(teams).flatMap(t=>[...t.starters,...t.bench,...t.staff])]) {
  for (const side of ['cover','home']) if (person[side]) person[side] = paths.get(person[side]);
  if (person.pictures) person.pictures = person.pictures.map(src=>paths.get(src));
}
write('miniprogram/generated/roster.js',"'use strict';\nmodule.exports = "+JSON.stringify({teams,archive,legends})+';\n');
for (const old of stale) fs.unlinkSync(old);
const games=['penalty.js','penalty-pitch.js','arcade.js'];
for (const file of games) write('miniprogram/generated/'+file,read('assets/'+file));
const serverFiles = ['club.js','club-store.js','club-roster.js','club-identity.js','security.js','club-lineup.js','club-trial.js','club-formations.js'];
write('miniprogram/generated/formations.js',read('cloudfunctions/publishLineup/club-formations.js'));
for (const name of serverFiles) write('cloudfunctions/clubWeChat/shared/'+name,read('cloudfunctions/publishLineup/'+name));
const project = JSON.parse(read('miniprogram/project.config.json'));
const config = JSON.parse(read('miniprogram/app.json'));
const pages = config.pages;
// A bundled public logo replaces the default screenshot on discussion shares.
const boardCover = 'generated/board-cover.jpg';
write('miniprogram/'+boardCover,fs.readFileSync(path.join(root,'assets/team/logo-home.jpg')));
const sources = new Set(['app.js','app.json','app.wxss','sitemap.json','generated/roster.js','generated/formations.js',...games.map(f=>'generated/'+f),boardCover,...cards]);
for (const dir of ['utils']) {
  for (const filename of fs.readdirSync(path.join(root,'miniprogram',dir))) {
    if (/^[a-z-]+\.js$/.test(filename)) sources.add(dir+'/'+filename);
  }
}
for (const page of [...pages,...(config.tabBar.custom ? ['custom-tab-bar/index'] : [])]) {
  for (const ext of ['.js','.json','.wxml','.wxss']) sources.add(page+ext);
}
let total = 0;
const pack = process.argv.includes('--package');
const trial = process.argv.includes('--sandbox');
const candidate = process.argv.includes('--candidate');
if (candidate && (!pack || trial)) throw Error('Use --candidate only with --package, without --sandbox');
const output = trial ? 'wx-trial/' : candidate ? 'wx-candidate/' : 'wx-dist/';
write('miniprogram/generated/channel.js', "module.exports = {sandbox:false};\n");
sources.add('generated/channel.js');
for (const file of sources) {
  const data = fs.readFileSync(path.join(root,'miniprogram',file));
  if (file.startsWith('generated/cards/')) checkPortrait(file,data);
  if (file.endsWith('.json')) JSON.parse(data.toString());
  if (file.endsWith('.js')) {
    const src = data.toString();
    if (file !== 'generated/roster.js' && /\?\.|\?\?/.test(src)) throw Error('Unsupported mini syntax '+file);
    new (require('node:vm').Script)(src,{filename:file});
  }
  total += data.length;
}
if (total > 2*1024*1024) throw Error('Main package exceeds 2 MiB');
console.log('Mini Program · '+cards.size+' JPEG portraits, '+pages.length+' pages, '+sources.size+' files, '+(total/1024).toFixed(0)+' KiB');
if (pack) {
  const appid = (trial ? process.env.LAOHE_TEST_APPID : process.env.LAOHE_MINI_APPID) || project.appid;
  if (trial && appid==='touristappid') throw Error('A sandbox AppID is required for this target');
  if (!trial && appid===process.env.LAOHE_TEST_APPID) throw Error('Refusing test AppID for a live target');
  if (appid!=='touristappid' && !/^wx[a-f0-9]{16}$/.test(appid)) throw Error('Use the registered WeChat Mini Program AppID');
  const target = {...project,appid,miniprogramRoot:'miniprogram/',cloudfunctionRoot:'cloudfunctions/',cloudbaseRoot:'cloudfunctions/'};
  if (candidate) target.projectname += '-candidate';
  if (trial) {
    delete target.cloudfunctionRoot;
    delete target.cloudbaseRoot;
    target.projectname += '-sandbox';
    target.description = '老和山足球 · 离线测试号';
  }
  const projectFile = output+'project.config.json';
  if (fs.existsSync(path.join(root,projectFile))) {
    const old = JSON.parse(read(projectFile));
    if (old.appid !== 'touristappid' && old.appid !== appid) throw Error('Refusing to switch an existing Mini Program AppID');
  }
  // Check the destination and limit before changing an existing IDE project.
  const outdated = staleCards(path.join(root,output,'miniprogram'),cards);
  for (const file of sources) write(output+'miniprogram/'+file,trial && file==='generated/channel.js'
    ? read('scripts/mini-sandbox.cjs') : fs.readFileSync(path.join(root,'miniprogram',file)));
  for (const old of outdated) fs.unlinkSync(old);
  write(projectFile,JSON.stringify(target,null,2)+'\n');
  if (trial) {
    console.log('wx-trial is ready for sandbox preview. Cloud access and uploads are disabled.');
    return;
  }
  const base = 'cloudfunctions/clubWeChat/';
  for (const file of ['index.js','config.json','package.json','identity.js',...serverFiles.map(file=>'shared/'+file)]) {
    write(output+base+file,read(base+file));
  }
  console.log(output+' is ready. '+(appid==='touristappid'?'Registration pending. No live login, preview or upload.':'Registered AppID included. Verify the environment association before upload.'));
}
