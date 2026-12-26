'use strict';
// Standalone directory for the offline public album. No cloud adapter, account
// pages, server functions or full-client bundle may enter this project.
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const crypto=require('node:crypto');
const root=fs.realpathSync(path.resolve(__dirname,'..'));
const source=path.join(root,'miniprogram-personal');
const generated=path.join(root,'miniprogram','generated');
const hash=data=>crypto.createHash('sha256').update(data).digest('hex');
const assert=(ok,reason)=>{if(!ok)throw Error(reason);};
const js=data=>Buffer.from("'use strict'\nmodule.exports = "+JSON.stringify(data)+'\n');
const {checkPortrait,staleCards} = require('./mini-photos.cjs');
const {packOptions} = require('../miniprogram/project.config.json');
const cardPattern=/^\/generated\/cards\/[a-f0-9]{16}\.jpg$/;
const pages=['home','album','memory','card','draft'].map(p=>'pages/'+p+'/'+p);

function buildFiles(){
  // The card URLs are resolved in JS. An IDE can display them in the simulator
  // even when unused-resource filtering would omit them from a phone package.
  assert(packOptions && Array.isArray(packOptions.include) && packOptions.include.some(entry=>
    entry.type==='folder' && entry.value==='generated/cards') && !(packOptions.ignore||[]).length,
    'The offline album must explicitly package generated/cards without exclusions');
  const files=new Map();
  const put=(name,data)=>files.set(name,Buffer.from(data));
  const pictures=new Set();
  const image=src=>{
    if(!src)return '';
    assert(cardPattern.test(src),'Unknown local image');
    pictures.add(src);
    return src;
  };
  const label=(n,s)=>n===undefined?'staff-'+s:String(n);
  function player(raw,group,index){
    const {name,num}=raw;
    const id=group+'-'+label(num,index)+'-'+hash(name).slice(0,8);
    const sides=[];
    const add=(src,title,side)=>{
      if(src && !sides.some(p=>p.src===src))sides.push({src:image(src),title,side});
    };
    if(num===undefined && raw.home===raw.cover)add(raw.home,'教练组','photo0');
    else {
      add(raw.home,'主场红','home');
      add(raw.cover,'客场蓝','away');
    }
    for(const [i,src] of (raw.pictures||[]).entries())add(src,raw.labels[i]||'旧照','photo'+i);
    assert(sides.length>0,'Missing published portrait');
    const person={id,group,name,num:num===undefined?'':num,sides,jersey:!!raw.jersey};
    if(raw.captain)person.captain=true;
    if(group==='memory'){
      person.note=raw.num===36?'这两张红蓝旧卡，留下了田治华当年身披 36 号的模样。':raw.caption;
      person.role=raw.status;
    }else person.role=group==='special'?'纪念卡':raw.role||raw.pos||'';
    return person;
  }
  const {teams,archive,legends}=require(path.join(generated,'roster.js'));
  const catalog={teams:[],memory:archive.map((p,i)=>player(p,'memory',i)),
    special:legends.map((p,i)=>player(p,'special',i))};
  for(const id of ['wings-8','zhiyin-8','legacy-11']){
    const t=teams[id];
    const team={id,title:t.title,formation:t.formation,
      season:id==='legacy-11'?'十一人制 · 历史名单':'星辰杯 · 八人制',
      label:id==='legacy-11'?'历史阵容':t.title};
    for(const key of ['starters','bench','staff'])team[key]=t[key].map((p,i)=>player(p,id,i));
    catalog.teams.push(team);
  }
  const {slots}=require('../cloudfunctions/publishLineup/club-formations');
  const people=catalog.teams.flatMap(t=>[...t.starters,...t.bench,...t.staff]).concat(catalog.memory,catalog.special);
  assert(new Set(people.map(p=>p.id)).size===people.length,'Two records have the same share target');
  for(const p of people){
    if(p.num!=='')assert(['home','away'].every(side=>p.sides.some(s=>s.side===side)),
      'Missing home or away card for '+p.id);
  }
  for(const t of catalog.teams){
    const play=slots[t.formation];
    assert(play && play.length===t.starters.length && t.starters.every((p,i)=>play.some(s=>s[0]===i && s[2])),
      'Missing original formation position for '+t.id);
  }
  put('generated/catalog.js',js(catalog));
  put('generated/slots.js',js(slots));
  for(const file of pictures){
    const data=fs.readFileSync(path.join(generated,path.basename(path.dirname(file)),path.basename(file)));
    checkPortrait(file.slice(1),data);
    put(file.slice(1),data);
  }
  put('generated/crest.jpg',fs.readFileSync(path.join(root,'assets','team','logo-home.jpg')));
  const config=JSON.parse(fs.readFileSync(path.join(source,'app.json'),'utf8'));
  assert(JSON.stringify(config.pages)===JSON.stringify(pages),'Unexpected page in offline app');
  const icons=[];
  for(const tab of (config.tabBar && config.tabBar.list)||[]){
    for(const key of ['iconPath','selectedIconPath']){
      if(!tab[key])continue;
      assert(/^icons\/[a-z-]+\.png$/.test(tab[key]),'Unexpected tab icon '+tab[key]);
      const data=fs.readFileSync(path.join(source,tab[key]));
      assert(data.length>8 && data.readUInt32BE(0)===0x89504e47,'Invalid PNG icon '+tab[key]);
      put(tab[key],data);
      icons.push(tab[key]);
    }
  }
  const list=['app.json','app.js','app.wxss','sitemap.json','book.js','pitch.wxml','pitch.wxss'];
  for(const page of pages)for(const ext of ['.json','.js','.wxml','.wxss'])list.push(page+ext);
  // Keep the inspected package byte-identical after a Windows checkout.
  for(const file of list)put(file,fs.readFileSync(path.join(source,file),'utf8').replace(/\r\n/g,'\n'));
  let bytes=0;
  for(const [name,data] of files){
    bytes+=data.length;
    if(name.endsWith('.jpg')||name.endsWith('.png'))continue;
    const s=data.toString('utf8');
    if(name.endsWith('.json'))JSON.parse(s);
    if(name.endsWith('.js'))new vm.Script(s,{filename:name});
    assert(!/https?:\/\/|cloud:\/\/|wx[a-f\d]{16}|(\?\.|\?\?)|open-type=["'](get|choose|contact)|web-view|cloudfunction|openId|unionId|appsecret|\/pages\/(board|me\/|arcade|draw|penalty)/i.test(s),'Unexpected service or unsupported syntax in '+name);
    for(const m of s.matchAll(/\bwx\.(\w+)/g)){
      assert(['navigateTo','navigateBack','switchTab','setStorageSync','getStorageSync','removeStorageSync',
        'showModal','showToast','pageScrollTo','hideShareMenu','setNavigationBarTitle','enableAlertBeforeUnload',
        'disableAlertBeforeUnload'].includes(m[1]),'Unexpected WeChat method '+m[1]);
    }
  }
  assert(bytes<2*1024*1024,'Offline app exceeds 2 MiB');
  return {files,bytes,portraits:pictures.size};
}

function buildProject(){
  const {files,bytes,portraits}=buildFiles();
  const base=path.join(root,'wx-personal');
  const dir=path.join(base,'miniprogram');
  const appid=process.env.LAOHE_MINI_APPID || 'touristappid';
  assert(appid==='touristappid'||(/^wx[a-f0-9]{16}$/.test(appid)&&appid!==process.env.LAOHE_TEST_APPID),'Check registered AppID');
  const config={projectname:'laohe-football-album',description:'老和山足球 · 球队资料册',
    appid,compileType:'miniprogram',miniprogramRoot:'miniprogram/',packOptions,
    setting:{urlCheck:true,es6:true,enhance:true,postcss:true,minified:true,compileHotReLoad:true}};
  const project=path.join(base,'project.config.json');
  function guard(file){
    if(!fs.existsSync(file))return;
    assert(!fs.lstatSync(file).isSymbolicLink()&&fs.realpathSync(file)===file,'Unexpected link '+file);
  }
  guard(base);
  guard(project);
  if(fs.existsSync(project)){
    const old=JSON.parse(fs.readFileSync(project,'utf8'));
    assert(old.projectname===config.projectname&&(old.appid===appid||old.appid==='touristappid'),'Refusing to change existing app');
  }
  const outdated=new Set(staleCards(dir,files));
  function checkTree(parent){
    guard(parent);
    if(!fs.existsSync(parent))return;
    for(const entry of fs.readdirSync(parent,{withFileTypes:true})){
      const file=path.join(parent,entry.name);
      guard(file);
      if(entry.isDirectory())checkTree(file);
      else assert(entry.isFile()&&(outdated.has(file)||files.has(path.relative(dir,file).split(path.sep).join('/'))),'Unexpected project file '+file);
    }
  }
  checkTree(dir);
  for(const [key,data] of files){
    const file=path.join(dir,key);
    fs.mkdirSync(path.dirname(file),{recursive:true});
    if(!fs.existsSync(file)||!fs.readFileSync(file).equals(data))fs.writeFileSync(file,data);
  }
  for(const old of outdated)fs.unlinkSync(old);
  fs.writeFileSync(project,JSON.stringify(config,null,2)+'\n');
  console.log('wx-personal · '+pages.length+' pages, '+portraits+' portraits, '+files.size+' files, '+bytes+' bytes');
}
if(require.main===module)buildProject();
module.exports={buildFiles};
