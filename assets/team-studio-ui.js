/* Local-only roster editor. This file is shared by the hosted and offline kits. */
(() => {
  'use strict';
  const T=window.TeamToolkit;
  const $=id=>document.getElementById(id);
  const shell=$('studio-shell').innerHTML;
  const seed=JSON.parse($('studio-seed').textContent);
  const board=document.querySelector('.ts-board');
  const current=()=>app.teams.find(t=>t.id===app.active);
  const byId=id=>current().players.find(p=>p.id===id);
  const modal=$('studio-modal');
  const first=seed.data ? T.unpack(seed.data) : T.demo();
  let app={teams:[first],active:first.id}, undo=null, selected=null, incoming=null;
  let formAction=null, onPhoto=null, draft=null, toastTimer, ready=false, modalOpener=null, exporting=false;
  window.TeamStudio=Object.freeze({
    current() {
      const t=current();
      return {id:t.id,name:t.name,kit:t.kit,players:t.players.map(p=>({...p}))};
    }
  });
  const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
  const icon=name=>'<svg class="ts-icon" aria-hidden="true"><use href="#ts-'+name+'"/></svg>';
  const button=(action,text,classes='',key='')=>'<button type="button" class="'+classes+'" data-ts="'+action+'" data-key="'+esc(key)+'">'+text+'</button>';
  const option=(value,text,selected)=>'<option value="'+esc(value)+'"'+(selected?' selected':'')+'>'+esc(text)+'</option>';
  const formations=shape=>T.layouts.map(k=>option(k,T.formation(k).text,k===shape)).join('');
  const amount=(n,suffix=' 人')=>n+suffix;
  const fileName=name=>name.replace(/[<>:"/\\|?*\u0000-\u001f]/g,'_').slice(0,56).trim()||'球队';
  function notice(text) {
    const el=$('ts-toast');
    clearTimeout(toastTimer);
    el.textContent=text;
    el.hidden=false;
    toastTimer=setTimeout(()=>{el.hidden=true;},2600);
  }
  function error(err) {
    if (!modal.open) return notice(err.message);
    const el=$('ts-error');
    el.textContent=err.message;
    el.hidden=false;
    el.scrollIntoView({block:'nearest'});
  }

  // Serialize local commits. A stale tab cannot silently replace fresher data.
  const dbKey='football.team.v1.'+seed.scope;
  let db,revision=null,writing=false,dirty=false,blocked=false;
  function dbOpen() {
    return new Promise((resolve,reject)=>{
      const req=indexedDB.open('football.team.studio',1);
      req.onupgradeneeded=()=>req.result.createObjectStore('rosters');
      req.onsuccess=()=>resolve(req.result);
      req.onerror=req.onblocked=()=>reject(Error('本机数据库暂时不可用。'));
    });
  }
  const conflict=()=>Error('另一页已保存新阵容。请先导出这页的改动，再刷新查看最新阵容。');
  function storage(next) {
    if (!db) {
      const old=JSON.parse(localStorage.getItem(dbKey));
      if (next) {
        if ((old?.revision??null)!==revision) throw conflict();
        localStorage.setItem(dbKey,JSON.stringify(next));
      }
      return old;
    }
    return new Promise((resolve,reject)=>{
      const tx=db.transaction('rosters',next?'readwrite':'readonly');
      const store=tx.objectStore('rosters');
      const req=store.get(dbKey);
      req.onsuccess=()=>{
        if (!next) return;
        if ((req.result?.revision??null)!==revision) {
          reject(conflict());
          tx.abort();
        } else {
          store.put(next,dbKey);
        }
      };
      tx.oncomplete=()=>resolve(req.result);
      tx.onerror=tx.onabort=()=>reject(tx.error||Error('名单写入失败。'));
    });
  }
  function warnSave(e) {
    $('ts-save').textContent='尚未保存';
    $('ts-alert').textContent=e.message.startsWith('另一页') ? e.message :
      '浏览器暂时无法保存，请离开前导出当前名单。有其他球队时请分别导出。';
    $('ts-alert').hidden=false;
  }
  async function save() {
    dirty=true;
    if (writing||blocked) return;
    writing=true;
    $('ts-save').textContent='保存中…';
    try {
      for (;;) {
        const record={revision:T.id(),state:app};
        await storage(record);
        revision=record.revision;
        if (record.state===app) break;
      }
      dirty=false;
      $('ts-save').textContent='已存本机';
      $('ts-alert').hidden=true;
    } catch (e) {
      warnSave(e);
    } finally {
      writing=false;
    }
  }
  addEventListener('beforeunload',e=>{
    if (dirty) { e.preventDefault(); e.returnValue=''; }
  });
  async function init() {
    try {
      let fallback=false;
      try { fallback=!!localStorage.getItem(dbKey); } catch {}
      if (!fallback) {
        try { db=await dbOpen(); } catch { /* Use localStorage if IndexedDB is unavailable. */ }
      }
      const saved=await storage();
      if (saved) {
        app=T.restore(saved.state);
        revision=saved.revision;
        $('ts-save').textContent='已存本机';
      } else {
        await save();
      }
    } catch (e) {
      blocked=true;
      warnSave(e);
    }
    ready=true;
    $('studio').setAttribute('aria-busy','false');
    render();
  }

  function view(value) {
    board.dataset.view=value;
    for (const b of document.querySelectorAll('.ts-mobile button[aria-pressed]')) b.setAttribute('aria-pressed',String(b.dataset.ts===value));
  }
  function clearSelection() {
    selected=null;
    incoming=null;
  }
  function reset() {
    clearSelection();
    $('ts-search-box').value='';
    $('ts-filter').value='all';
    view('lineup');
  }
  function commit(next,text,{changeTeam=false,allowUndo=true}={}) {
    undo=allowUndo?app:null;
    app=next;
    if (changeTeam) reset(); else clearSelection();
    if (modal.open) modal.close();
    render();
    save();
    if (text) notice(text);
  }
  function update(t,message) {
    T.checkSize(t);
    commit({...app,teams:app.teams.map(item=>item.id===t.id?{...t,demo:false}:item)},message);
  }
  function addTeam(t) {
    const existing=app.teams.filter(item=>!item.demo);
    const base=t.name;
    for (let i=2;existing.some(x=>x.name===t.name);i++) {
      const suffix=' ('+i+')';
      t.name=Array.from(base).slice(0,28-suffix.length).join('')+suffix;
    }
    commit({teams:[...existing,t],active:t.id},'已加入「'+t.name+'」',{changeTeam:true});
  }
  function ink(hex) {
    const [r,g,b]=hex.slice(1).match(/../g).map(x=>parseInt(x,16));
    return r*299+g*587+b*114>149000?'#102d4c':'#fff';
  }
  function shirt(num,hex) {
    return '<span class="ts-shirt" style="color:'+hex+'"><svg viewBox="0 0 60 52" aria-hidden="true"><use href="#ts-shirt"/></svg><b style="color:'+ink(hex)+'">'+num+'</b></span>';
  }
  function render() {
    const t=current(), color=t[t.kit+'Color'];
    $('ts-teams').innerHTML=app.teams.map(team=>option(team.id,team.name,team.id===app.active)).join('');
    $('ts-example').hidden=!t.demo;
    $('ts-formation').innerHTML=formations(t.shape);
    document.title=t.name+' · 球队工作台';
    $('studio').style.setProperty('--ts-kit',color);
    $('studio').style.setProperty('--ts-ink',ink(color));
    for (const b of document.querySelectorAll('.ts-kits button')) {
      b.setAttribute('aria-pressed',String(t.kit===b.dataset.ts));
      b.firstElementChild.style.background=t[b.dataset.ts+'Color'];
    }
    for (const b of document.querySelectorAll('[data-ts="undo"]')) b.disabled=!undo;
    $('ts-count').textContent='首发 '+t.slots.filter(Boolean).length+' / '+t.slots.length;
    $('ts-total').textContent=amount(t.players.length);
    const enough=t.players.length>=2;
    $('ts-game-info').textContent=enough ? t.name+' · '+amount(t.players.length) : '加入至少 2 名球员即可开局';
    for (const b of document.querySelectorAll('.ts-games button')) b.disabled=!enough;
    drawPitch();
    drawList();
  }
  function drawPitch() {
    const activeEl=document.activeElement;
    const focusKey=activeEl && (activeEl.closest('#ts-pitch,#ts-bench,#ts-guide')) ?
      {ts:activeEl.dataset.ts,key:activeEl.dataset.key} : null;
    const t=current(), color=t[t.kit+'Color'];
    const layout=T.formation(t.shape);
    let k=0;
    $('ts-pitch').innerHTML=layout.rows.map(r=>{
      const tokens=[];
      for (let j=0;j<r.count;j++) {
        const slot=k++, p=byId(t.slots[slot]);
        const label=p?p.num+' 号 '+p.name:'空位';
        const img=p?.[t.kit];
        const face=img?'<span class="ts-face"><img src="'+img+'" alt="" decoding="async"><b>'+p.num+'</b></span>':shirt(p?.num||'',color);
        tokens.push('<button class="ts-slot" type="button" data-ts="slot" data-key="'+slot+'" aria-pressed="'+(slot===selected)+'" aria-label="'+esc(r.role+' '+label)+'" title="'+esc(label)+'">'+
          (p?face:'<span class="ts-open">'+icon('plus')+'</span>')+'<span class="ts-name">'+esc(p?.name||r.role)+'</span></button>');
      }
      return '<div class="ts-row ts-row-'+r.count+'">'+tokens.join('')+'</div>';
    }).join('');
    const active=selected!==null?byId(t.slots[selected]):null;
    const bench=T.bench(t);
    let hint='';
    if (incoming) {
      hint='<span>点场上球员，换上 <strong>'+esc(byId(incoming).name)+'</strong></span>'+button('cancel','取消');
    } else if (selected!==null) {
      hint=(active?'<span>点另一人换位</span>'+button('edit','编辑','',active.id)+button('bench','下场','',active.id):
        '<span>点替补填入</span>'+(t.players.length<99?button('new','新增球员'):''))+button('cancel','取消');
    } else if (!t.players.length) {
      hint='<span>先把队友加进来</span>'+button('new','新增球员')+button('bulk','批量录入','ts-primary');
    } else {
      const message=bench.length?'点替补上场，点两人换位':
        t.slots.includes(null)?'点空位加人，点两人换位':'点球员编辑，点两人换位';
        hint='<span>'+message+'</span>'+(t.players.length>=2?button('split','快速分队'):'')+button('poster','保存首发图');
    }
    $('ts-guide').innerHTML=hint;
    $('ts-bench').innerHTML=bench.length?'<strong>替补</strong>'+bench.map(p=>
      button('place','<b>'+p.num+'</b>'+esc(p.name),'ts-sub'+(incoming===p.id?' ts-picked':''),p.id)).join(''):'';
    if (focusKey && activeEl && !activeEl.isConnected && !modal.open) {
      const sel=focusKey.ts==='slot'||focusKey.ts==='place'
        ? `[data-ts="${focusKey.ts}"][data-key="${CSS.escape(focusKey.key||'')}"]`
        : focusKey.ts ? `#ts-guide [data-ts="${CSS.escape(focusKey.ts)}"]` : '';
      const target=sel ? $('studio').querySelector(sel) : null;
      if (target) target.focus({preventScroll:true});
    }
  }
  // Keep decoded photos and keyboard focus while changing slots or searching.
  // Replacing all 99 cards each time can cost tens of MB per tap.
  const cardCache=new WeakMap();
  function rosterCard(p,kit) {
    let card=cardCache.get(p);
    if (!card) {
      const node=document.createElement('div');
      node.className='ts-card';
      node.dataset.player=p.id;
      node.innerHTML='<button type="button" class="ts-thumb" data-ts="photo"></button>'+
        '<button type="button" class="ts-bio" data-ts="edit"><b></b><span><strong></strong><small></small></span></button>'+
        '<button type="button"></button>';
      for (const b of node.children) b.dataset.key=p.id;
      node.querySelector('b').textContent=p.num;
      node.querySelector('strong').textContent=p.name;
      card={node,role:node.querySelector('small'),thumb:node.firstElementChild,change:node.lastElementChild};
      cardCache.set(p,card);
    }
    if (card.kit!==kit) {
      card.kit=kit;
      card.thumb.setAttribute('aria-label','更换'+p.name+(kit==='home'?'主场':'客场')+'照片');
      if (p[kit]) {
        const img=new Image();
        img.loading='lazy';
        img.decoding='async';
        img.alt='';
        img.src=p[kit];
        card.thumb.replaceChildren(img);
      } else card.thumb.innerHTML=icon('photo');
    }
    return card;
  }
  function drawList() {
    const t=current(),q=$('ts-search-box').value.trim().toLowerCase(),filter=$('ts-filter').value;
    const container=$('ts-cards');
    let index=0,shown=0;
    for (const p of t.players) {
      const starting=t.slots.includes(p.id);
      const {node,role,change}=rosterCard(p,t.kit);
      if (container.children[index]!==node) container.insertBefore(node,container.children[index]||null);
      index++;
      const matches=!q||[p.num,p.name,p.role].some(v=>String(v).toLowerCase().includes(q));
      node.hidden=!matches||filter==='start'&&!starting||filter==='bench'&&starting||filter==='missing'&&!!p[t.kit];
      if (node.hidden) continue;
      shown++;
      const replacing=selected!==null&&p.id!==t.slots[selected];
      const subText=replacing?(starting?'换位':'换上'):starting?'下场':'上场';
      role.textContent=(starting?'首发':'替补')+(p.role?' · '+p.role:'');
      role.className=starting?'ts-in':'';
      change.dataset.ts=starting&&!replacing?'bench':'place';
      change.textContent=subText;
      change.setAttribute('aria-label',p.num+' 号 '+p.name+' '+subText);
      change.className=starting?'ts-out':'ts-on';
    }
    while (container.children.length>index) container.lastElementChild.remove();
    if (!shown) container.insertAdjacentHTML('beforeend','<div class="ts-blank">'+(t.players.length?
      '没有找到匹配的球员'+button('all','查看全部'):
      '把表格中的号码、姓名和位置一起粘贴过来。'+button('bulk','粘贴全队名单'))+'</div>');
  }

  function slotTap(n) {
    const t=current(), key=t.slots[n];
    if (incoming) return update(T.sub(t,n,incoming),'已换上 '+byId(incoming).name);
    if (T.canAddAt(t,n,selected,incoming)) return playerForm(null,n);
    if (selected===null) {
      selected=n;
    } else if (selected===n) {
      clearSelection();
    } else if (t.slots[selected]||key) {
      const result=t.slots[selected] ? T.sub(t,n,t.slots[selected]) : T.sub(t,selected,key);
      return update(result,'首发已调整');
    } else {
      selected=n;
    }
    drawPitch();
    drawList();
    if (selected!==null&&!t.slots[selected]) $('ts-bench').scrollIntoView({block:'nearest'});
  }
  function place(id) {
    const t=current();
    if (incoming===id) clearSelection();
    else {
      const n=selected??t.slots.indexOf(null);
      if (n>=0) return update(T.sub(t,n,id),byId(id).name+' 已上场');
      incoming=id;
    }
    view('lineup');
    drawPitch();
    drawList();
    if (matchMedia('(max-width: 800px)').matches) board.scrollIntoView({block:'nearest'});
  }
  function dialog(title,html,action,submit,extra='') {
    if (!modal.open) modalOpener=document.activeElement;
    $('ts-modal-heading').textContent=title;
    $('ts-content').innerHTML=html;
    $('ts-actions').innerHTML=extra+button('close',submit?'取消':'完成')+
      (submit?'<button type="submit" class="ts-primary">'+submit+'</button>':'');
    formAction=action;
    $('ts-error').hidden=true;
    if (!modal.open) modal.showModal();
    modal.scrollTop=0;
    const first=$('ts-content').querySelector('input:not([type="file"]),textarea,button');
    (first||$('ts-modal-heading')).focus({preventScroll:true});
  }
  function confirmRemove(title,html,action) {
    dialog(title,'<p>'+html+'</p><p class="ts-subtle">确认后可以撤销上一步。</p>',action,'确认移除');
    $('ts-actions').querySelector('[type="submit"]').className='ts-danger';
    $('ts-actions').querySelector('button').focus();
  }
  function teamForm(create) {
    const t=current();
    const value=create?'':t.name;
    const color=(kit,title)=>{
      const v=create?T.swatches[kit==='home'?0:1]:t[kit+'Color'];
      return '<fieldset><legend>'+title+'球衣</legend><div class="ts-colors">'+
        T.swatches.map((hex,i)=>'<button type="button" aria-label="'+['红色','蓝色','绿色','深蓝','金色','白色'][i]+'" data-ts="color" data-key="'+hex+'" aria-pressed="'+(hex===v)+'" style="background:'+hex+'"></button>').join('')+
        '<input type="color" id="ts-'+kit+'-color" aria-label="自选'+title+'球衣颜色" value="'+v+'"></div></fieldset>';
    };
    const setup=create?'<label>阵型<select id="ts-shape">'+formations(t.shape)+'</select></label>'+rowsField(true):'';
    dialog(create?'新建球队':'球队设置',
      '<label>球队名称<input id="ts-name" required maxlength="28" placeholder="输入队名" value="'+esc(value)+'" autocomplete="off"></label>'+
      setup+color('home','主场')+color('away','客场'),()=>{
        const data={name:$('ts-name').value,homeColor:$('ts-home-color').value,awayColor:$('ts-away-color').value};
        if (create) {
          const squad=T.team({...data,shape:$('ts-shape').value});
          addTeam(T.append(squad,$('ts-rows').value));
        } else {
          data.name=T.label(data.name,'队名',28);
          if (app.teams.some(team=>team.id!==t.id&&team.name===data.name)) throw Error('这支球队已经存在，请换个队名。');
          update({...t,...data},'球队设置已保存');
        }
      },create?'创建球队':'保存',create?'':button('delete-team','移除球队','ts-link-danger'));
  }
  function rowsField(optional) {
    return '<label>粘贴名单'+(optional?'（可选）':'')+
      '<textarea id="ts-rows" '+(optional?'':'required ')+'rows="4" maxlength="10000" placeholder="9 林川 前锋&#10;阿齐 7 中场&#10;宋林"></textarea></label>'+
      '<p class="ts-subtle">一行一人，可从表格复制。位置可省，没写号码会自动补号。</p><p id="ts-preview" aria-live="polite"></p>';
  }
  function previewRows() {
    const output=$('ts-preview');
    try {
      const rows=T.parseRows($('ts-rows').value,$('ts-shape')?[]:current().players);
      output.className='';
      output.textContent=rows.length?'将加入 '+amount(rows.length)+' · '+rows.slice(0,3).map(p=>p.num+' '+p.name).join('、')+(rows.length>3?'…':''):'';
    } catch (e) {
      output.textContent=e.message;
      output.className='ts-link-danger';
    }
  }
  function bulkForm() {
    dialog('批量加入球员',rowsField(false),()=>{
      const t=current();
      const next=T.append(t,$('ts-rows').value);
      const count=next.players.length-t.players.length;
      if (!count) throw Error('请输入至少一名球员。');
      $('ts-filter').value='all';
      $('ts-search-box').value='';
      update(next,'已加入 '+amount(count));
    },'加入名单');
  }

  function playerForm(p,requestedSlot=selected) {
    const t=current();
    let n=1;
    while (t.players.some(m=>m.num===n)) n++;
    if (!p&&n>99) throw Error('每队最多 99 人。');
    draft={home:p?.home||'',away:p?.away||''};
    const target=!p&&requestedSlot!==null&&!t.slots[requestedSlot]?requestedSlot:null;
    dialog(p?'编辑球员':'新增球员',
      '<div class="ts-info"><label>姓名<input id="ts-player-name" required maxlength="20" autocomplete="off" placeholder="球员姓名" value="'+esc(p?.name||'')+'"></label>'+
      '<label>号码<input id="ts-num" required type="number" inputmode="numeric" min="1" max="99" value="'+(p?.num??n)+'"></label></div>'+
      '<label>常踢位置（可选）<input id="ts-role" list="ts-roles" maxlength="16" placeholder="前锋、中场、后卫或门将" autocomplete="off" value="'+esc(p?.role||'')+'"></label>'+
      '<datalist id="ts-roles"><option value="前锋"><option value="中场"><option value="后卫"><option value="门将"></datalist>'+
      '<div id="ts-photos"></div><p class="ts-subtle">照片会在本机压缩。支持 JPG、PNG 和 WebP，每张最多 12 MB。</p>',()=>{
        const raw={...draft,name:$('ts-player-name').value,num:Number($('ts-num').value),role:$('ts-role').value.trim()};
        const next=T.setMember(t,raw,p?.id||null,target);
        if (!p) {
          $('ts-filter').value='all';
          $('ts-search-box').value='';
        }
        update(next,p?'球员资料已更新':'已加入 '+raw.name);
      },p?'保存':'加入名单',p?button('delete-player','移除球员','ts-link-danger',p.id):'');
    drawPhotos();
  }
  function drawPhotos() {
    $('ts-photos').innerHTML=['home','away'].map(kit=>{
      const title=kit==='home'?'主场':'客场';
      return '<div><button type="button" data-ts="draft" data-key="'+kit+'">'+
        (draft[kit]?'<img src="'+draft[kit]+'" alt="">':icon('photo'))+
        '<span>'+title+' · '+(draft[kit]?'换照片':'加照片')+'</span></button>'+
        (draft[kit]?button('clear-photo','移除'+title+'照','ts-link-danger',kit):'')+'</div>';
    }).join('');
  }
  function loadImage(src) {
    return new Promise((resolve,reject)=>{
      const img=new Image();
      img.onload=()=>resolve(img);
      img.onerror=()=>reject(Error('这张照片无法打开，请换一张。'));
      img.src=src;
    });
  }
  async function allowedPhoto(file) {
    if (['image/jpeg','image/png','image/webp'].includes(file.type)) return true;
    if (file.type && file.type!=='application/octet-stream') return false;
    try {
      const head=new Uint8Array(await file.slice(0,12).arrayBuffer());
      if (head.length>=3 && head[0]===0xff && head[1]===0xd8 && head[2]===0xff) return true;
      if (head.length>=8 && head[0]===0x89 && head[1]===0x50 && head[2]===0x4e && head[3]===0x47) return true;
      if (head.length>=12 && head[0]===0x52 && head[1]===0x49 && head[2]===0x46 && head[3]===0x46 &&
          head[8]===0x57 && head[9]===0x45 && head[10]===0x42 && head[11]===0x50) return true;
    } catch {}
    return /\.(?:jpe?g|png|webp)$/i.test(file.name||'');
  }
  async function resizePhoto(file) {
    if (!file||file.size>12*1024*1024||!(await allowedPhoto(file))) {
      throw Error('请选择 12 MB 以内的 JPG、PNG 或 WebP 照片。');
    }
    const url=URL.createObjectURL(file);
    let canvas;
    try {
      const img=await loadImage(url);
      if (!img.naturalWidth||!img.naturalHeight||img.naturalWidth*img.naturalHeight>48000000) {
        throw Error('照片尺寸过大，请换一张普通照片。');
      }
      const ratio=Math.min(1,600/img.naturalWidth,800/img.naturalHeight);
      canvas=document.createElement('canvas');
      canvas.width=Math.max(1,Math.round(img.naturalWidth*ratio));
      canvas.height=Math.max(1,Math.round(img.naturalHeight*ratio));
      const ctx=canvas.getContext('2d');
      ctx.fillStyle='#e7eef1';
      ctx.fillRect(0,0,canvas.width,canvas.height);
      ctx.drawImage(img,0,0,canvas.width,canvas.height);
      for (const q of [.85,.7,.5]) {
        const src=canvas.toDataURL('image/jpeg',q);
        if (src.length<T.MAX_IMAGE) return src;
      }
      throw Error('照片太大，请选更小的图片。');
    } finally {
      if (canvas) { canvas.width=0; canvas.height=0; }
      URL.revokeObjectURL(url);
    }
  }
  function choosePhoto(done) {
    onPhoto=done;
    $('ts-upload').value='';
    $('ts-upload').click();
  }
  async function replacePhoto(file,done) {
    if (!file) return;
    try { done(await resizePhoto(file)); } catch (e) { error(e); }
  }
  function savePhoto(key) {
    const t=current(),kit=t.kit;
    return src=>{
      if (current()!==t||modal.open||!byId(key)) throw Error('球队已改变，请重新选择照片。');
      update(T.setMember(t,{...byId(key),[kit]:src},key),'已更换'+(kit==='home'?'主场':'客场')+'照片');
    };
  }

  function download(blob,name) {
    const url=URL.createObjectURL(blob);
    const link=document.createElement('a');
    link.download=name;
    link.href=url;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(()=>URL.revokeObjectURL(url),60000);
  }
  async function portable(t) {
    const sources=Object.create(null);
    await Promise.all([...T.styles,...T.scripts].map(async file=>{
      const node=document.querySelector('[data-studio-file="'+file+'"]');
      if (!node) throw Error('缺少离线文件，请刷新重试。');
      if (!node.src&&!node.href) {
        sources[file]=node.textContent;
      } else {
        if (location.protocol==='file:') throw Error('从源码打开时，请先在网站或离线版里导出。这里也可以先保存 JSON 名单。');
        const url=T.exportResource(file,location.href,node.src||node.href);
        const response=await fetch(url,{mode:'same-origin',redirect:'error',credentials:'omit'});
        if (!response.ok) throw Error('下载游戏资源失败，请联网后重试。');
        const text=await response.text();
        if (/^\s*(?:<!doctype|<html)/i.test(text)) throw Error('游戏资源暂时不可用，请刷新后重试。');
        sources[file]=text;
      }
    }));
    return new Blob([T.standalone(shell,sources,t)],{type:'text/html;charset=utf-8'});
  }
  async function importFile(file) {
    if (!file) return;
    try {
      if (file.size>T.MAX_FILE) throw Error('名单文件过大，请选择 30 MB 内的 JSON 文件。');
      const t=T.unpack(JSON.parse(await file.text()));
      dialog('导入球队','<p><strong>'+esc(t.name)+'</strong> · '+amount(t.players.length)+'</p><p>会新建一支独立的球队，保留现有名单。</p>',()=>addTeam(t),'导入球队');
    } catch (e) {
      error(e instanceof SyntaxError?Error('请打开导出的 JSON 名单文件。'):e);
    }
  }

  async function poster(t) {
    const c=document.createElement('canvas');
    c.width=1080;
    c.height=1440;
    const ctx=c.getContext('2d'),layout=T.formation(t.shape);
    const color=t.color;
    const font=(text,x,y,size,max,fill='#fff',weight=700)=>{
      ctx.fillStyle=fill;
      ctx.font=weight+' '+size+'px "PingFang SC","Microsoft YaHei",sans-serif';
      ctx.fillText(String(text),x,y,max);
    };
    const circle=(x,y,r)=>{
      ctx.beginPath();
      ctx.arc(x,y,r,0,Math.PI*2);
    };
    const jersey=new Path2D('M21 2Q30 11 39 2L53 8l6 15-11 4-3-6v29H15V21l-3 6-11-4L7 8Z');
    ctx.fillStyle='#102d4c';
    ctx.fillRect(0,0,c.width,c.height);
    ctx.textBaseline='middle';
    font(t.kit==='home'?'主场首发':'客场首发',64,58,31,330,'#f6cf82');
    font(t.name,60,138,68,956);
    ctx.textAlign='right';
    font(layout.text,1018,58,30,600,'#f6cf82');
    for (let i=0;i<10;i++) {
      ctx.fillStyle=i%2?'#13684e':'#16745a';
      ctx.fillRect(36,210+110*i,1008,110);
    }
    ctx.lineWidth=4;
    ctx.strokeStyle='#ffffff61';
    ctx.strokeRect(62,236,956,1048);
    ctx.beginPath();
    ctx.moveTo(62,760);
    ctx.lineTo(1018,760);
    ctx.stroke();
    circle(540,760,118);
    ctx.stroke();
    ctx.fillStyle=ctx.strokeStyle;
    circle(540,760,5);
    ctx.fill();
    for (const y of [236,1284]) {
      const dir=y===236?1:-1;
      ctx.strokeRect(290,y,500,160*dir);
      ctx.strokeRect(445,y,190,66*dir);
      circle(540,y+dir*128,4);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(457,y+dir*160);
      ctx.quadraticCurveTo(540,y+dir*244,623,y+dir*160);
      ctx.stroke();
    }
    ctx.textAlign='center';
    let index=0;
    for (const [i,r] of layout.rows.entries()) {
      for (let j=0;j<r.count;j++) {
        const p=t.starters[index++];
        if (!p) continue;
        const w=Math.min(350,956/r.count);
        const x=540+(j-(r.count-1)/2)*w;
        const y=236+1048*(i+.5)/layout.rows.length-24;
        let img;
        if (p.photo) {
          try { img=await loadImage(p.photo); } catch {}
        }
        ctx.save();
        ctx.fillStyle=color;
        ctx.strokeStyle='#fff';
        if (img) {
          circle(x,y,55);
          ctx.fill();
          ctx.stroke();
          ctx.clip();
          const s=Math.min(img.naturalWidth,img.naturalHeight);
          ctx.drawImage(img,(img.naturalWidth-s)/2,(img.naturalHeight-s)*.22,s,s,x-55,y-55,110,110);
        } else {
          ctx.translate(x-60,y-54);
          ctx.scale(2,2);
          ctx.lineWidth=1.4;
          ctx.lineJoin='round';
          ctx.fill(jersey);
          ctx.stroke(jersey);
          font(p.num,30,31,21,26,ink(color),900);
        }
        ctx.restore();
        const title=(img?p.num+' ':'')+p.name;
        ctx.font='700 32px "PingFang SC","Microsoft YaHei",sans-serif';
        const labelWidth=Math.min(w-14,Math.max(110,Math.ceil(ctx.measureText(title).width)+34));
        ctx.fillStyle='#082b27ea';
        ctx.fillRect(x-labelWidth/2,y+55,labelWidth,52);
        font(title,x,y+83,32,w-30);
      }
    }
    font('首发 '+amount(t.starters.filter(Boolean).length)+'   ·   替补 '+amount(t.benchCount),540,1373,31,956);
    return new Promise((resolve,reject)=>c.toBlob(blob=>blob?resolve(blob):reject(Error('海报生成失败，请稍后重试。')),'image/png'));
  }
  // Keep a draw only for this exact roster until the page reloads. It never
  // reaches storage, undo history or an exported team.
  const lastDraw=new WeakMap();
  function splitDialog(t) {
    const players=[...t.players].sort((a,b)=>a.num-b.num);
    let sides=lastDraw.get(t.players),picked=null;
    dialog('快速分队',$('ts-split-template').innerHTML,
      ()=>groups.hidden?draw():copyList(),'开始分队',
      '<button type="button" id="ts-repick" hidden>重选球员</button>'+
      '<button type="button" id="ts-redraw" hidden>重新分队</button>');
    const attendance=$('ts-attendance'),groups=$('ts-groups'),list=$('ts-checklist'),find=$('ts-find');
    const submit=$('ts-actions').querySelector('[type="submit"]'),cancel=$('ts-actions').querySelector('[data-ts="close"]');
    const edit=$('ts-repick'),again=$('ts-redraw'),columns=$('ts-sides'),note=$('ts-split-note'),text=$('ts-copy-list');
    const person=p=>'<b>'+p.num+'</b><span>'+esc(p.name)+(p.role?'<small>'+esc(p.role)+'</small>':'')+'</span>';
    list.innerHTML=players.map(p=>'<label><input type="checkbox" checked>'+person(p)+'</label>').join('');
    const checks=[...list.querySelectorAll('input')];
    const present=()=>players.filter((p,i)=>checks[i].checked);
    const drawn=()=>new Set(sides?.flat().map(p=>p.id));
    function sameAttendance(pool) {
      const ids=drawn();
      return sides&&ids.size===pool.length&&pool.every(p=>ids.has(p.id));
    }
    function count() {
      const pool=present(),n=pool.length;
      $('ts-present').textContent='到场 '+n+' / '+players.length;
      $('ts-everyone').disabled=n===players.length;
      $('ts-nobody').disabled=n===0;
      submit.disabled=n<2;
      submit.textContent=n<2?'至少选 2 人':sameAttendance(pool)?'查看分队':'开始分队';
    }
    function markAll(value) {
      for (const c of checks) c.checked=value;
      count();
    }
    list.addEventListener('change',count);
    $('ts-everyone').onclick=()=>markAll(true);
    $('ts-nobody').onclick=()=>markAll(false);
    find.hidden=players.length<=12;
    find.oninput=()=>{
      const q=find.value.trim().toLowerCase();
      checks.forEach((c,i)=>{
        const p=players[i];
        c.parentElement.hidden=!!q&&![p.name,p.num,p.role].some(v=>String(v).toLowerCase().includes(q));
      });
      $('ts-no-match').hidden=checks.some(c=>!c.parentElement.hidden);
      list.scrollTop=0;
    };
    find.onkeydown=event=>{
      if (event.key==='Enter'&&!event.isComposing) event.preventDefault();
    };
    const guide='点两队各一人交换。刷新后清空分队。';
    function showResult(result) {
      attendance.hidden=cancel.hidden=result;
      groups.hidden=edit.hidden=again.hidden=!result;
      text.hidden=true;
      text.value='';
      picked=null;
      if (result) submit.textContent='复制名单';
      else {
        find.value='';
        find.oninput();
        count();
      }
      modal.scrollTop=0;
      submit.focus({preventScroll:true});
    }
    function draw(reshuffle=false) {
      const pool=present();
      if (reshuffle||!sameAttendance(pool)) {
        sides=T.splitTeams(pool,reshuffle?sides:null);
        lastDraw.set(t.players,sides);
      }
      again.textContent=pool.length===2?'互换主客':'重新分队';
      columns.innerHTML=sides.map((side,i)=>{
        const title=(i?'客队':'主队')+' · '+amount(side.length);
        const color=i?t.awayColor:t.homeColor;
        return '<section aria-label="'+title+'" style="--ts-swatch:'+color+'">'+
          '<h3>'+title+'</h3>'+side.map((p,j)=>
            '<button type="button" data-side="'+i+'" data-index="'+j+'" aria-pressed="false">'+person(p)+'</button>'
          ).join('')+'</section>';
      }).join('');
      note.textContent=reshuffle?'已重新分队。点两边各一人可交换。':guide;
      showResult(true);
      columns.scrollTop=0;
    }
    edit.onclick=()=>showResult(false);
    again.onclick=()=>draw(true);
    columns.onclick=event=>{
      const b=event.target.closest('button[data-side]');
      if (!b) return;
      const {side,index}=b.dataset,p=sides[side][index];
      text.hidden=true;
      text.value='';
      if (picked) picked.setAttribute('aria-pressed','false');
      if (picked&&picked.dataset.side!==side) {
        const q=sides[picked.dataset.side][picked.dataset.index];
        sides=T.swapSplit(sides,p.id,q.id);
        lastDraw.set(t.players,sides);
        picked.innerHTML=person(p);
        b.innerHTML=person(q);
        picked=null;
        note.textContent='已交换 '+p.num+' 号和 '+q.num+' 号。';
      } else {
        picked=picked===b?null:b;
        if (picked) picked.setAttribute('aria-pressed','true');
        note.textContent=picked?'已选 '+p.num+' 号，点'+(side==='0'?'客队':'主队')+'交换或再点取消。':guide;
      }
    };
    async function copyList() {
      const snapshot=sides,value=T.splitText(t.name,snapshot);
      const active=()=>modal.open&&groups.isConnected&&!groups.hidden&&sides===snapshot;
      try {
        await navigator.clipboard.writeText(value);
        if (active()) {
          note.textContent='已复制分队名单，可以粘贴到群聊。';
          text.hidden=true;
        }
      } catch {
        if (!active()) return;
        note.textContent='请长按下方名单，选中后复制。';
        text.value=value;
        text.hidden=false;
        text.focus();
        text.select();
        text.scrollTop=0;
      }
    }
    if (sides) {
      const ids=drawn();
      checks.forEach((c,i)=>{c.checked=ids.has(players[i].id);});
      draw();
    } else {
      count();
      submit.focus({preventScroll:true});
    }
  }
  function shareMenu() {
    const t=current();
    const blank=seed.scope==='web'&&/^https?:$/.test(location.protocol)?
      button('blank',icon('share')+'<span>复制空白工作台链接<small>邀请别的球队来用，不带本机名单</small></span>'):'';
    dialog('分享「'+t.name+'」','<p class="ts-subtle">HTML 和 JSON 包含全队姓名及主客场照片。分享前请征得球员同意。</p>'+
      '<div class="ts-share">'+
      button('html',icon('ball')+'<span>离线球场 · HTML<small>浏览器打开就能玩。改完请重新导出再发。</small></span>')+
      button('json',icon('memory')+'<span>可编辑名单 · JSON<small>换设备、备份或导入其他工作台</small></span>')+
      button('poster',icon('photo')+'<span>首发海报 · PNG<small>队名、阵型、首发姓名、号码和当前照片。替补只显示人数。</small></span>')+
        (t.players.length>=2?button('split',icon('split')+'<span>快速分队<small>勾选到场球员，复制主客队名单</small></span>'):'')+
      blank+'</div>');
  }
  async function copyBlankLink() {
    const link=location.origin+new URL('./teams.html',location.href).pathname;
    try {
      await navigator.clipboard.writeText(link);
      modal.close();
      notice('已复制工作台链接，不含球队资料');
    } catch {
      dialog('复制空白工作台链接','<label>长按复制，不含球队资料<input id="ts-link" readonly value="'+esc(link)+'"></label>');
      $('ts-link').select();
    }
  }
  async function exportFile(kind,b) {
    if (exporting) return;
    exporting=true;
    const t=current();
    const original=b.innerHTML;
    const siblings=[...modal.querySelectorAll('.ts-share button')];
    siblings.forEach(el=>{el.disabled=true;});
    b.textContent='准备中…';
    try {
      let blob,name;
      if (kind==='html') {
        blob=await portable(t);
        name='离线球场.html';
      } else if (kind==='json') {
        blob=new Blob([JSON.stringify(T.pack(t))],{type:'application/json'});
        name='球队名单.json';
      } else {
        blob=await poster(T.posterData(t));
        name='首发阵容.png';
      }
      download(blob,fileName(t.name)+'-'+name);
      if (modal.open&&b.isConnected) modal.close();
      notice('已生成 '+name+'，请查看下载列表');
    } catch (e) {
      error(e instanceof TypeError?Error('导出失败，请检查网络后重试。'):e);
    } finally {
      exporting=false;
      siblings.forEach(el=>{if (el.isConnected) el.disabled=false;});
      if (b.isConnected) b.innerHTML=original;
    }
  }

  function action(b) {
    const {ts,key}=b.dataset;
    const t=current();
    switch (ts) {
      case 'play':
        $('ts-games-title').scrollIntoView({block:'center'});
        if (!$('penalty-btn').disabled) $('penalty-btn').focus({preventScroll:true});
        return;
      case 'squad':
      case 'lineup': return view(ts);
      case 'home':
      case 'away':
        if (t.kit!==ts) {
          ({state:app,undo}=T.changeKit(app,undo,ts));
          render();
          save();
        }
        return;
      case 'slot': return slotTap(Number(key));
      case 'cancel': clearSelection(); drawPitch(); drawList(); return;
      case 'place': return place(key);
      case 'bench': return update(T.sub(t,t.slots.indexOf(key),null),byId(key).name+' 已转替补');
      case 'arrange': return update(T.arrange(t),'已按常踢位置排好首发');
      case 'undo': if (undo) commit(undo,'已撤销上一步',{changeTeam:undo.active!==app.active,allowUndo:false}); return;
      case 'all': $('ts-search-box').value=''; $('ts-filter').value='all'; drawList(); return;
      case 'close': modal.close(); return;
      case 'edit-team': return teamForm(false);
      case 'new-team': return teamForm(true);
      case 'delete-team':
        return confirmRemove('移除球队','从本机移除「'+esc(t.name)+'」以及队内 '+amount(t.players.length)+'的资料和照片？',()=>{
          const teams=app.teams.filter(x=>x.id!==t.id);
          if (!teams.length) teams.push(T.team({name:'我的球队'}));
          commit({teams,active:teams[0].id},'球队已移除，可撤销',{changeTeam:true});
        });
      case 'color': {
        const input=b.parentElement.querySelector('input');
        input.value=key;
        input.dispatchEvent(new Event('input',{bubbles:true}));
        return;
      }
      case 'new': return playerForm(null);
      case 'edit': return playerForm(byId(key));
      case 'bulk': return bulkForm();
      case 'delete-player':
        return confirmRemove('移除球员','将 '+byId(key).num+' 号「'+esc(byId(key).name)+'」及其照片从这支球队移除？',()=>{
          update(T.remove(t,key),'球员已移除，可撤销');
        });
      case 'photo': return choosePhoto(savePhoto(key));
      case 'draft': {
        const target=draft;
        return choosePhoto(src=>{
          if (!modal.open||draft!==target||!$('ts-photos')) return;
          draft[key]=src;
          drawPhotos();
        });
      }
      case 'clear-photo': draft[key]=''; drawPhotos(); return;
      case 'import': $('ts-import-file').value=''; $('ts-import-file').click(); return;
      case 'share': return shareMenu();
      case 'split': return splitDialog(t);
      case 'blank': return copyBlankLink();
      case 'html':
      case 'json':
      case 'poster': return exportFile(ts,b);
    }
  }
  $('studio').addEventListener('click',event=>{
    const b=event.target.closest('button[data-ts]');
    if (!b||!ready) return;
    try { action(b); } catch (e) { error(e); }
  });
  $('ts-form').addEventListener('submit',event=>{
    event.preventDefault();
    if (formAction) {
      try { formAction(); } catch (e) { error(e); }
    }
  });
  $('ts-form').addEventListener('input',event=>{
    const el=event.target;
    $('ts-error').hidden=true;
    if (el.id==='ts-rows') previewRows();
    if (el.type==='color') {
      for (const b of el.parentElement.querySelectorAll('button')) b.setAttribute('aria-pressed',String(el.value===b.dataset.key));
    }
  });
  $('ts-teams').addEventListener('change',e=>{
    commit({...app,active:e.target.value},'',{changeTeam:true,allowUndo:false});
  });
  $('ts-formation').addEventListener('change',e=>update(T.arrange(current(),e.target.value),'已换阵，未上场的球员在替补席'));
  $('ts-upload').addEventListener('change',e=>replacePhoto(e.target.files[0],onPhoto));
  $('ts-import-file').addEventListener('change',e=>importFile(e.target.files[0]));
  $('ts-search-box').addEventListener('input',drawList);
  $('ts-filter').addEventListener('change',drawList);
  $('ts-cards').addEventListener('dragover',e=>{ if (e.target.closest('[data-player]')) e.preventDefault(); });
  $('ts-cards').addEventListener('drop',e=>{
    const row=e.target.closest('[data-player]');
    if (!row) return;
    e.preventDefault();
    replacePhoto(e.dataTransfer.files[0],savePhoto(row.dataset.player));
  });
  modal.addEventListener('close',()=>{
    if (modal.open) return;
    formAction=null;
    draft=null;
    onPhoto=null;
    const prev=modalOpener;
    modalOpener=null;
    if (prev && prev.isConnected && typeof prev.focus==='function') prev.focus({preventScroll:true});
  });
  document.addEventListener('keydown',event=>{
    if (event.key==='Escape'&&!document.querySelector('dialog[open]')&&(selected!==null||incoming)) {
      clearSelection();
      drawPitch();
      drawList();
    }
  });
  init();
})();
