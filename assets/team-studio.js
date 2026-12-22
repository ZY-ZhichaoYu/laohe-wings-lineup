/* Portable football rosters. Only explicit team fields cross the export boundary. */
(function (root, make) {
  'use strict';
  const api = make();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.TeamToolkit = api;
})(typeof globalThis === 'undefined' ? this : globalThis, function () {
  'use strict';
  const MAX_IMAGE = 520000, MAX_FILE = 30 * 1024 * 1024;
  const layouts = ['5-211','5-121','7-231','7-321','8-322','8-331','8-232','11-433','11-442','11-4231','11-352'];
  const swatches = ['#ad3036','#19599c','#16745a','#102d4c','#f6cf82','#f6f7f8'];
  const hasText = v => typeof v === 'string' && !!v.trim();
  const id = () => Date.now().toString(36) + Math.random().toString(36).slice(2,12);
  const color = v => /^#[a-f\d]{6}$/i.test(v) && typeof v === 'string';
  const number = n => Number.isInteger(n) && n >= 1 && n <= 99;
  function label(value, title, max) {
    if (!hasText(value) || Array.from(value.trim()).length>max || /[\u0000-\u001f\u007f]/.test(value)) {
      throw Error(title+'请填 1 至 '+max+' 个字。');
    }
    return value.trim();
  }
  function photo(value) {
    if (!value) return '';
    if (typeof value !== 'string' || value.length>MAX_IMAGE ||
        !/^data:image\/(?:jpeg;base64,\/9j\/|png;base64,iVBORw0KGgo|webp;base64,UklGR)[A-Za-z0-9+/]+={0,2}$/.test(value)) {
      throw Error('有一张照片格式不对或尺寸过大，请重新选择。');
    }
    return value;
  }
  function member(raw, key) {
    if (!raw || !number(raw.num)) throw Error('号码请填 1 至 99 的整数。');
    return { id:key, num:raw.num, name:label(raw.name,'姓名',20),
      role:raw.role?label(raw.role,'位置',16):'', home:photo(raw.home), away:photo(raw.away) };
  }
  function formation(key) {
    if (!layouts.includes(key)) throw Error('请选择可用的阵型。');
    const [size,shape] = key.split('-');
    const counts = [...shape.split('').reverse().map(Number),1];
    return {size:Number(size), text:size+' 人制 · '+shape.split('').join('-'),
      rows:counts.map((count,row)=>({
        count, role:row===counts.length-1?'门将':row===0?'前锋':row===counts.length-2?'后卫':'中场'
      }))};
  }
  function team({name,shape='8-322',homeColor=swatches[0],awayColor=swatches[1],kit='home'}) {
    if (!color(homeColor)||!color(awayColor)||!['home','away'].includes(kit)) throw Error('请检查主客场球衣颜色。');
    return {id:id(),name:label(name,'队名',28),shape,homeColor,awayColor,kit,players:[],
      slots:Array(formation(shape).size).fill(null)};
  }
  function position(value) {
    if (/门将|守门|门卫|GK|keeper/i.test(value)) return '门将';
    if (/后卫|后防|中卫|边卫|^[LCRW]?B$|DF/i.test(value)) return '后卫';
    if (/中场|前腰|后腰|前卫|MF|^[LRACD]?M[F]?$|CAM|CDM/i.test(value)) return '中场';
    if (/前锋|边锋|中锋|FW|ST|CF|^[LR]W$/i.test(value)) return '前锋';
    return '';
  }
  // The temporary draw never holds a roster object, photo, or starting slot.
  function splitTeams(players,previous=null,random=Math.random) {
    if (!Array.isArray(players)||players.length<2||players.length>99) throw Error('请选择 2 至 99 名到场球员。');
    const ids=new Set(),numbers=new Set();
    const pool=players.map(({id,num,name,role})=>{
      if (!hasText(id)||ids.has(id)||!number(num)||numbers.has(num)) throw Error('请检查到场球员和号码是否重复。');
      ids.add(id);
      numbers.add(num);
      return {id,num,name:label(name,'姓名',20),role:position(role)};
    });
    for (let i=pool.length-1;i>0;i--) {
      const j=Math.floor(random()*(i+1));
      [pool[i],pool[j]]=[pool[j],pool[i]];
    }
    // Keep alternating across position boundaries. Each position and the
    // overall attendance then differ by at most one, even with missing roles.
    const buckets=new Map(),sides=[[],[]];
    for (const p of pool) {
      if (!buckets.has(p.role)) buckets.set(p.role,[]);
      buckets.get(p.role).push(p);
    }
    let side=random()<0.5?0:1;
    for (const group of buckets.values()) for (const p of group) {
      sides[side].push(p);
      side=1-side;
    }
    // Avoid a no-op redraw (including a pure colour flip). Swap within a
    // position, or any pair if all positions are unique. Two can only flip.
    const same=old=>sides[0].length===old.length&&sides[0].every(p=>old.some(q=>q.id===p.id));
    if (previous&&(same(previous[0])||(pool.length>2&&same(previous[1])))) {
      const a=sides[0].find(p=>sides[1].some(q=>q.role===p.role))||sides[0][0];
      const b=sides[1].find(q=>q.role===a.role)||sides[1][0];
      sides[0][sides[0].indexOf(a)]=b;
      sides[1][sides[1].indexOf(b)]=a;
    }
    const order=['门将','后卫','中场','前锋',''];
    return sides.map(group=>group.sort((a,b)=>order.indexOf(a.role)-order.indexOf(b.role)||a.num-b.num));
  }
  function swapSplit(sides,first,second) {
    const pair=sides.map(group=>group.find(p=>p.id===first||p.id===second));
    if (!pair[0]||!pair[1]) throw Error('请从主客队各选一人。');
    return sides.map((group,i)=>group.map(p=>p===pair[i]?pair[1-i]:p));
  }
  function splitText(name,sides) {
    const member=p=>'#'+p.num+' '+p.name+(p.role==='门将'?'（门将）':'');
    const lines=sides.map((group,i)=>(i?'客队':'主队')+'（'+group.length+' 人）\n'+group.map(member).join('、'));
    return name+' · '+(sides[0].length+sides[1].length)+' 人到场\n\n'+lines.join('\n\n');
  }
  function arrange(squad,shape=squad.shape) {
    const layout=formation(shape);
    const byId=new Map(squad.players.map(p=>[p.id,p]));
    const order=[...new Set([...squad.slots.filter(Boolean),...byId.keys()])];
    const roles=layout.rows.flatMap(r=>Array(r.count).fill(r.role));
    const slots=roles.map(role=>{
      const i=order.findIndex(k=>position(byId.get(k).role)===role);
      return i<0?null:order.splice(i,1)[0];
    });
    return {...squad,shape,slots:slots.map(k=>k || order.shift() || null)};
  }
  // Accept spreadsheet rows, CSV and either order of a name and its shirt number.
  // Reserve every explicit number before filling gaps, including numbers on later rows.
  function parseRows(source,players=[]) {
    const used=new Set(players.map(p=>p.num));
    const list=[];
    for (const [i,row] of String(source).split(/\r\n?|[\n;；]/).entries()) {
      const line=row.replace(/№/g,'#').normalize('NFKC').trim();
      if (!line) continue;
      // Preserve spaces in names pasted from a spreadsheet or comma-separated list.
      const columns=/[\t,、]/.test(line);
      const parts=(columns?line.split(/[\t,、]/):line.split(/\s+/)).map(s=>s.trim()).filter(Boolean);
      if (!parts.length) continue;
      if (!list.length && /^(?:球衣)?(?:号码|背号|姓名|名字|name|number)$/i.test(parts[0]) && parts.length>1) continue;
      let num;
      const first=/^[#№]?([+-]?\d+(?:\.\d+)?)号?$/;
      const joined=/^#?(\d+)号?([^\d\s#.,+-].*)$/;
      const prefix=parts[0].match(joined);
      if (prefix && prefix[2]!=='号') {
        parts[0]=prefix[2];
        parts.unshift(prefix[1]);
      }
      const idx=parts.findIndex(p=>first.test(p));
      if (idx>=0) {
        num=Number(parts.splice(idx,1)[0].match(first)[1]);
        if (!number(num)) throw Error('第 '+(i+1)+' 行的号码须为 1 至 99。');
        if (used.has(num)) throw Error('第 '+(i+1)+' 行的 '+num+' 号已被使用，请换个号码。');
        used.add(num);
      }
      if (!parts.length || parts.some(part=>first.test(part))) throw Error('第 '+(i+1)+' 行请只填写一名球员。');
      let name=parts.shift();
      if (!columns&&/^[a-z]/i.test(name)) {
        while (parts.length&&/^[a-z]/i.test(parts[0])&&!position(parts[0])) name+=' '+parts.shift();
      }
      list.push({name:label(name,'第 '+(i+1)+' 行姓名',20),num,role:parts.length?label(parts.join(' '),'第 '+(i+1)+' 行位置',16):''});
      if (list.length+players.length>99) throw Error('每队最多 99 人。');
    }
    return list.map(row=>{
      if (!row.num) {
        let n=1;
        while (used.has(n)) n++;
        row.num=n;
        used.add(n);
      }
      return member(row,id());
    });
  }
  function append(squad,rows) {
    const players=squad.players.concat(parseRows(rows,squad.players));
    if (!squad.players.length) return arrange({...squad,players});
    const fresh=players.slice(squad.players.length);
    return {...squad,players,slots:squad.slots.map(k=>k || fresh.shift()?.id || null)};
  }
  function setMember(squad,raw,key=null,slot=null) {
    const player=member(raw,key || id());
    const {players,slots}=squad;
    if (key && !players.some(p=>p.id===key)) throw Error('这名球员已不在队中。');
    if (players.some(p=>p.id!==key && p.num===player.num)) throw Error(player.num+' 号已被使用，请换个号码。');
    if (key) return {...squad,players:players.map(p=>p.id===key ? player : p)};
    const place=slot===null ? slots.indexOf(null) : slot;
    if (slot!==null && slots[slot]!==null) throw Error('该位置已有球员。');
    return {...squad,players:players.concat(player),slots:slots.map((k,i)=>i===place?player.id:k)};
  }
  function remove(squad,key) {
    return {...squad,players:squad.players.filter(p=>p.id!==key),slots:squad.slots.map(k=>k===key?null:k)};
  }
  function sub(squad,slot,key) {
    if (!Number.isInteger(slot)||slot<0||slot>=squad.slots.length ||
        (key!==null && !squad.players.some(p=>p.id===key))) throw Error('球员或位置无效。');
    const slots=squad.slots.slice();
    const from=slots.indexOf(key);
    if (key && from>=0) slots[from]=slots[slot];
    slots[slot]=key;
    return {...squad,slots};
  }
  function bench(squad) {
    return squad.players.filter(p=>!squad.slots.includes(p.id));
  }
  function canAddAt(squad,slot,selected,incoming) {
    return !incoming&&selected===null&&squad.slots[slot]===null&&
      squad.players.length<99&&!bench(squad).length;
  }
  // Changing the displayed kit is navigation. Carry it over to the pending
  // undo snapshot for this team without losing the actual edit.
  function changeKit(state,undo,kit) {
    if (!['home','away'].includes(kit)) throw Error('请检查主客场球衣。');
    const apply=value=>value&&({...value,teams:value.teams.map(t=>t.id===state.active?{...t,kit}:t)});
    return {state:apply(state),undo:apply(undo)};
  }
  // A starter poster never needs the names, numbers or photos of substitutes.
  function posterData(squad) {
    const {kit,name,shape}=squad;
    const refs=new Map(squad.players.map(p=>[p.id,p]));
    const starters=squad.slots.map(key=>{
      const p=refs.get(key);
      return p?{name:p.name,num:p.num,photo:p[kit]}:null;
    });
    return {name,shape,kit,color:squad[kit+'Color'],starters,benchCount:bench(squad).length};
  }
  function demo() {
    const squad=team({name:'青柏联队'});
    return {...append(squad,'9 林川 前锋\n11 夏禾 前锋\n7 阿齐 中场\n10 江远 中场\n3 许扬 后卫\n5 大鹏 后卫\n2 小北 后卫\n1 宋林 门将\n6 阿木 中场\n12 高远 后卫'),demo:true};
  }
  function pack(squad) {
    const {name,shape,kit,homeColor,awayColor}=squad;
    const refs=new Map(squad.players.map(p=>[p.id,p.num]));
    return {format:'football-team',version:1,team:{name,shape,kit,homeColor,awayColor,
      players:squad.players.map(({num,name,role,home,away})=>({num,name,role,home,away})),
      starters:squad.slots.map(key=>key===null?null:refs.get(key))}};
  }
  function checkSize(squad) {
    if (squad.players.reduce((n,p)=>n+p.home.length+p.away.length,0)>MAX_FILE-128*1024) {
      throw Error('全队照片已接近 30 MB，请换用小一点的照片。');
    }
    return squad;
  }
  // IDB state keeps stable local player IDs for game progress. Portable bundles
  // never supply these IDs and always open as a new team.
  function restore(state) {
    const ids=new Set();
    function key(s) {
      if (typeof s!=='string'||!/^[a-z0-9]{8,36}$/.test(s)||ids.has(s)) throw Error('本机名单标识无效。');
      ids.add(s);
      return s;
    }
    const teams=state.teams.map(data=>{
      const t=team(data);
      t.id=key(data.id);
      t.players=data.players.map(raw=>member(raw,key(raw.id)));
      const refs=new Set(t.players.map(p=>p.id));
      if (new Set(t.players.map(p=>p.num)).size!==t.players.length||data.slots.length!==t.slots.length) throw Error('本机名单有误。');
      t.slots=data.slots.map(id=>{
        if (id!==null&&!refs.delete(id)) throw Error('本机首发名单有误。');
        return id;
      });
      if (data.demo===true) t.demo=true;
      return checkSize(t);
    });
    if (!teams.some(t=>t.id===state.active)) throw Error('请检查本机球队记录。');
    return {teams,active:state.active};
  }
  function unpack(data) {
    if (!data || data.format!=='football-team' || data.version!==1 || !data.team) throw Error('请导入由球队工作台导出的 JSON 名单。');
    const source=data.team;
    const squad=team(source);
    if (!Array.isArray(source.players)||source.players.length>99||!Array.isArray(source.starters)||
        source.starters.length!==squad.slots.length) throw Error('名单人数与阵型不符。');
    const map=new Map();
    let bytes=0;
    for (const raw of source.players) {
      const p=member(raw,id());
      bytes+=p.home.length+p.away.length;
      if (bytes>MAX_FILE) throw Error('照片总量过大，请缩小后重新导入。');
      if (map.has(p.num)) throw Error('导入名单里有重复号码。');
      map.set(p.num,p.id);
      squad.players.push(p);
    }
    const seen=new Set();
    squad.slots=source.starters.map(n=>{
      if (n===null) return null;
      if (seen.has(n)||!map.has(n)) throw Error('导入名单中的首发号码无效。');
      seen.add(n);
      return map.get(n);
    });
    return checkSize(squad);
  }
  const styles=['team-studio.css','penalty.css','arcade.css'];
  const scripts=['team-studio.js','team-studio-ui.js','penalty.js','penalty-pitch.js','penalty-poster.js','penalty-ui.js','arcade.js','arcade-ui.js'];
  // Reuse the exact public bundle loaded by this page when making an offline
  // copy. Never forward the team's URL, an arbitrary source URL or a fragment.
  function exportResource(file,page,loaded) {
    if(!styles.includes(file) && !scripts.includes(file))throw Error('无法识别的工作台资源。');
    const url=new URL('./assets/'+file,page);
    const asset=new URL(loaded,page);
    if(asset.origin===url.origin && asset.pathname===url.pathname &&
      /^\?(?:v=[0-9a-f]{12}|source=\d{1,8})$/.test(asset.search))url.search=asset.search;
    return url;
  }
  function safeJSON(data) {
    return JSON.stringify(data).replace(/</g,'\\u003c').replace(/>/g,'\\u003e').replace(/&/g,'\\u0026');
  }
  function inlineScript(name,source) {
    if (name==='penalty.js') {
      const marked=/(\/\/ team-specials:start)[\s\S]*?(\/\/ team-specials:end)/;
      if (!marked.test(source)) throw Error('点球游戏资源需要更新，请刷新后重试。');
      // Public player-specific commentary belongs only to the original website.
      source=source.replace(marked,'$1\n  const specials = {};\n  $2');
    }
    return source.replace(/<\/script/gi,'<\\/script');
  }
  // Build from a static shell and a fixed set of game files. Never serialize a
  // live app tree, browser storage, other teams, or a partially edited form.
  function standalone(shell,sources,squad=null,scope=id()) {
    if (!shell || /<script\b/i.test(shell)) throw Error('离线模板不完整。');
    if (typeof scope!=='string'||!/^[a-z0-9]{8,36}$/.test(scope)) throw Error('离线版标识无效。');
    for (const filename of [...styles,...scripts]) {
      if (typeof sources[filename]!=='string'||!sources[filename].trim()) throw Error('没有找到 '+filename+'，请刷新后重试。');
    }
    const values={scope,data:squad ? pack(squad) : null};
    return [
      '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">',
      '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">',
      '<meta name="theme-color" content="#102d4c"><title>球队工作台</title>',
      '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data: blob:; style-src \'unsafe-inline\'; script-src \'unsafe-inline\'; object-src \'none\'; base-uri \'none\'; form-action \'none\'">',
      ...styles.map(f=>'<style data-studio-file="'+f+'">'+sources[f].replace(/<\/style/gi,'<\\/style')+'</style>'),
      '</head><body><div id="studio-shell">'+shell+'</div>',
      '<script id="studio-seed" type="application/json">'+safeJSON(values)+'</script>',
      ...scripts.map(f=>'<script data-studio-file="'+f+'">'+inlineScript(f,sources[f])+'</script>'),
      '</body></html>'
    ].join('\n');
  }
  return {layouts,formation,label,id,swatches,team,append,arrange,parseRows,sub,setMember,remove,bench,canAddAt,changeKit,
    splitTeams,swapSplit,splitText,
    posterData,demo,pack,checkSize,restore,unpack,standalone,exportResource,styles,scripts,MAX_FILE,MAX_IMAGE};
});
