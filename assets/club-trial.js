/* A shared team proposal is deliberately separate from the poster editor.
 * Only the anonymous projection is readable outside a verified team session. */
(function (root, make) {
  'use strict';
  if (typeof module === 'object' && module.exports) module.exports = make();
  else root.LaoheTrial = make();
})(globalThis, function () {
  'use strict';
  const teams = ['wings-8','zhiyin-8','legacy-11'];
  const formats = id => id === 'legacy-11' ? ['433','442','352','4231'] : ['8-232','8-322','8-331'];
  const check = (condition, clubCode='LINEUP_UNAVAILABLE') => {
    if (!condition) throw Object.assign(new Error('trial'),{clubCode});
  };
  const errors = {
    VERSION_CONFLICT:'其他人刚更新了试排或正式阵容。重新载入会放弃本次修改。',
    MEMBERS_ONLY:'当前账号没有这支球队的试排权限，请核对队员认领状态。',
    INVALID_LINEUP:'阵型或名单有变，请重新载入后再试。',
    LINEUP_UNAVAILABLE:'暂时读不到完整阵容，请稍后刷新。',
    PAUSED:'球队暂时停止调整试排，已同步的试排仍可查看。',
    SESSION:'账号已切换，请重新核对身份。'
  };
  const message = err => errors[err?.clubCode] || '连接暂时中断，请稍后再试。';
  const players = sheet => sheet.starters.concat(sheet.bench);
  const number = p => p.num;
  function project(id, source) {
    check(teams.includes(id) && source?.team===id && formats(id).includes(source.formation));
    check(typeof source.updatedAt==='string' && Number.isFinite(Date.parse(source.updatedAt)));
    check(Array.isArray(source.starters) && source.starters.length===(id==='legacy-11'?11:8) &&
      Array.isArray(source.bench) && source.bench.length<=40);
    const seen = new Set();
    const player = p => {
      check(Number.isInteger(p?.num) && p.num>=0 && p.num<=999 && !seen.has(p.num) &&
        typeof p.name==='string' && p.name.trim() && p.name.length<=32);
      seen.add(p.num);
      return {num:p.num,name:p.name};
    };
    return {team:id,formation:source.formation,updatedAt:source.updatedAt,
      starters:source.starters.map(player),bench:source.bench.map(player)};
  }
  function sameRoster(a,b) {
    const roster = new Map(players(a).map(p=>[p.num,p.name]));
    return roster.size===players(b).length && players(b).every(p=>roster.get(p.num)===p.name);
  }
  function sameOrder(a,b) {
    return a.formation===b.formation && players(a).map(number).join()===players(b).map(number).join();
  }
  function swap(sheet, a, b) {
    const all = players(sheet);
    const left = all.findIndex(p=>p.num===a), right = all.findIndex(p=>p.num===b);
    check(left>=0 && right>=0,'INVALID_LINEUP');
    [all[left],all[right]] = [all[right],all[left]];
    return {...sheet,starters:all.slice(0,sheet.starters.length),bench:all.slice(sheet.starters.length)};
  }
  function rows(sheet, formations) {
    const slots = formations[sheet.formation].slots;
    const counts = [...sheet.formation.replace(/^8-/,'')].reverse().map(Number).concat(1);
    let index = 0;
    return counts.map(n=>{
      const row = slots.slice(index,index+n);
      index += n;
      return row.map(slot=>({...sheet.starters[slot.playerIndex],role:slot.role}));
    });
  }

  function create({active,access,read,request,changed,denied}) {
    let page = null, serial = 0, watching = 0, identity = '';
    const signature = () => {
      const a = access();
      return [a.signedIn,a.code,a.badge,a.canTrial,a.teamReader,a.paused,a.pending].join('|');
    };
    const owner = () => {
      const a = access();
      return page && page.team===active && a.signedIn===true && a.canTrial===true &&
        !a.paused && a.badge===active && a.code || '';
    };
    const emit = patch => {
      page = {...page,...patch};
      identity = signature();
      changed(page);
    };
    const viewing = team => ({team,trial:null,loading:true,note:'',error:false});
    function close() {
      ++serial;
      page = null;
    }
    function open(id=active) {
      if (!teams.includes(id) || page?.draft || page?.editor) return;
      page = viewing(id);
      return refresh();
    }
    function pause() {
      if (watching && watching===serial) ++serial;
      watching = 0;
    }
    async function refresh(quiet=false) {
      if (!page || page.editor || quiet && (page.loading || page.error || watching===serial)) return;
      const token = ++serial, id = page.team;
      if (quiet) watching = token;
      else emit({loading:true,note:'',error:false});
      try {
        const result = await read(id);
        if (token!==serial) return;
        check(result?.ok,result?.code);
        const trial = result.trial===null ? null : project(id,result.trial);
        if (quiet && trial?.updatedAt===page.trial?.updatedAt) return;
        emit({trial,loading:false,error:false,note:quiet ? trial ? '已更新到最新试排。' : '当前试排已失效，请等队员重新同步。' : ''});
      } catch (e) {
        if (token===serial) emit({loading:false,error:true,note:page.trial
          ? '更新失败，已保留上次试排。请手动刷新。' : message(e)+'请手动刷新。'});
      } finally { if (watching===token) watching = 0; }
    }
    function drop(note) {
      ++serial;
      const {team,trial} = page;
      emit({...viewing(team),trial,draft:null,editor:'',lineup:null,pick:null,loading:false,
        conflict:false,dirty:false,note,error:!!note});
    }
    function identityChanged() {
      if (!page || identity===signature()) return;
      if (page.editor && owner()!==page.editor) drop(errors.SESSION);
      else if (!page.editor) emit({});
    }
    function failure(token,e) {
      if (token!==serial) return;
      const code = e?.clubCode;
      if (['MEMBERS_ONLY','FORBIDDEN','LOGIN_REQUIRED','SESSION','NEED_NICKNAME','PAUSED'].includes(code)) {
        drop(message({clubCode:errors[code]?code:'MEMBERS_ONLY'}));
        denied();
      } else if (page.draft) {
        emit({loading:false,error:true,note:message(e),
          conflict:['VERSION_CONFLICT','INVALID_LINEUP','LINEUP_UNAVAILABLE'].includes(code)});
      } else drop(message(e));
    }
    async function edit() {
      const editor = owner();
      if (!editor || page.loading || (page.draft && !page.conflict)) return;
      const token = ++serial;
      emit({editor,loading:true,note:'正在核对最新阵容…',error:false});
      try {
        const result = await request('trialForEdit');
        if (token!==serial) return;
        check(result?.ok,result?.code);
        check(owner()===editor && result.editor===editor,'SESSION');
        const lineup = project(active,result.lineup);
        const trial = result.trial===null ? null : project(active,result.trial);
        check(!trial || sameRoster(lineup,trial));
        emit({lineup,trial,draft:trial||lineup,loading:false,dirty:false,conflict:false,
          pick:null,note:'',error:false});
      } catch (e) { failure(token,e); }
    }
    function adjust(formation,num) {
      if (!page?.draft || page.loading || page.conflict) return;
      if (owner()!==page.editor) return drop(errors.SESSION);
      let draft = page.draft, pick = null;
      if (formation) {
        if (!formats(active).includes(formation)) return;
        draft = {...draft,formation};
      } else {
        if (!players(draft).some(p=>p.num===num)) return;
        if (page.pick===null) pick = num;
        else if (page.pick!==num) draft = swap(draft,page.pick,num);
      }
      emit({draft,pick,dirty:!sameOrder(page.trial||page.lineup,draft),note:'',error:false});
    }
    async function save() {
      if (!page?.draft || page.loading || page.conflict) return;
      const {editor,lineup,trial,draft} = page;
      if (owner()!==editor) return drop(errors.SESSION);
      const trialData = {formation:draft.formation,starters:draft.starters.map(number),
        bench:draft.bench.map(number),baseUpdatedAt:lineup.updatedAt,baseTrialAt:trial?.updatedAt||''};
      const token = ++serial;
      emit({loading:true,note:'正在同步试排…',error:false,pick:null});
      try {
        const result = await request('saveTrial',{trialData});
        if (token!==serial) return;
        check(result?.ok,result?.code);
        check(owner()===editor && result.editor===editor,'SESSION');
        const saved = project(active,result.trial);
        check(sameRoster(lineup,saved) && sameOrder(draft,saved));
        page = {...viewing(active),trial:saved,loading:false,note:'试排已同步，正式阵容未改动。'};
        changed(page);
      } catch (e) { failure(token,e); }
    }
    function cancel() {
      if (page?.editor && !(page.loading && page.draft)) drop('');
    }
    return {open,close,refresh,pause,edit,save,cancel,adjust,owner,identityChanged,current:()=>page};
  }

  const trialURL = (origin,id) => {
    check(teams.includes(id));
    return origin+'/?team='+id+'&trial=1';
  };
  function install(options) {
    const {active,access,official,origin,formations,escape,time,claim,board} = options;
    const launchers = document.querySelectorAll('[data-trial-open]');
    // The public mirror has no CloudBase session or cross-origin read access.
    if (!official) {
      for (const button of launchers) {
        const link = document.createElement('a');
        link.id = button.id;
        link.dataset.trialOpen = '';
        link.href = trialURL(origin,active);
        link.referrerPolicy = 'no-referrer';
        link.innerHTML = button.innerHTML;
        button.replaceWith(link);
      }
      return;
    }
    const byId = id => document.getElementById(id);
    const modal = byId('club-trial'), sheet = byId('trial-sheet'), actions = byId('trial-actions');
    const status = byId('trial-feedback'), tabs = byId('trial-teams').querySelectorAll('button');
    const model = create({...options,changed:paint});
    let confirm = '', timer;
    function stopWatch() {
      clearInterval(timer);
      timer = undefined;
      model.pause();
    }
    function watch() {
      const page = model.current();
      if (!modal.open || !page || page.editor || page.loading || page.error ||
          document.hidden || navigator.onLine===false) return stopWatch();
      if (timer===undefined) timer = setInterval(()=>model.refresh(true),30000);
    }
    const button = (cmd,label,primary=false,disabled=false) =>
      `<button type="button" data-trial="${cmd}" class="${primary?'club-primary':''}"${disabled?' disabled':''}>${label}</button>`;
    const link = (url,label) => `<a href="${escape(url)}" referrerpolicy="no-referrer">${label}</a>`;
    function field(data,page) {
      const chip = (p,bench=false) => {
        const html = `<b>${p.num}</b><span>${escape(p.name)}</span>`;
        if (!page.draft) return `<div class="trial-player">${html}</div>`;
        const desc = (bench?'替补':p.role)+'，'+p.num+' 号 '+p.name;
        return `<button type="button" class="trial-player" data-trial-num="${p.num}"
          aria-label="${escape(desc)}" aria-pressed="${page.pick===p.num}"
          ${page.loading||page.conflict||confirm?'disabled':''}>${html}</button>`;
      };
      const pitch = rows(data,formations).map(row=>
        `<div class="trial-line">${row.map(p=>chip(p)).join('')}</div>`).join('');
      return `<div class="trial-pitch" role="group" aria-label="首发阵容">${pitch}</div>
        <h3 id="trial-reserves" tabindex="-1">替补 · ${data.bench.length} 人</h3>
        <div class="trial-bench">${data.bench.map(p=>chip(p,true)).join('')}</div>`;
    }
    function publicActions(page) {
      const a = access(), id = page.team;
      const local = id===active;
      let html = local ? button('public','看台留言') : link(origin+'/?team='+id+'&club=1','看台留言');
      if (local && a.teamReader) html += button('team','队内讨论');
      if (model.owner()) return html + button('edit',page.trial?'调整试排':'开始试排',true,page.loading);
      if (!local) {
        if (a.badge===id) return html + link(trialURL(origin,id),'切到本队试排');
        return html + link(origin+'/?team='+id+'&club=login',a.signedIn?'查看认证':'登录认领');
      }
      const label = !a.signedIn ? '登录认领' : a.pending ? '认领进度' : a.badge ? '查看认证' : '认领队员';
      return html + button('claim',label);
    }
    function paint(page) {
      const {team,trial,draft,loading,conflict} = page;
      const current = document.activeElement;
      const oldTop = modal.scrollTop;
      if (!draft) confirm = '';
      for (const tab of tabs) {
        tab.setAttribute('aria-pressed',String(tab.dataset.trialTeam===team));
        tab.disabled = !!page.editor;
      }
      modal.querySelector('[data-trial="close"]').disabled = !!draft && loading;
      byId('trial-title').textContent = draft ? '调整试排' : '球队试排';
      let bar, hint;
      if (draft) {
        const choices = formats(team).map(id=>`<option value="${id}" ${draft.formation===id?'selected':''}>${formations[id].label}</option>`).join('');
        bar = `<strong>${trial?'从上次试排调整':'从正式阵容开始'}</strong><label>阵型 <select id="trial-formation"
          ${loading||conflict||confirm?'disabled':''}>${choices}</select></label>`;
        hint = '点两人换位或换人。同步后公开，正式阵容不变。';
        actions.innerHTML = confirm
          ? button('keep','继续调整') + button('discard','放弃修改',true)
          : button('cancel','取消',false,loading) + (conflict
            ? button('reload','重新载入',true,loading)
            : button('save','保存并同步',true,loading || !!trial && !page.dirty));
      } else {
        const version = trial ? `<strong>公开试排 · ${formations[trial.formation].label}</strong>
          <time datetime="${escape(trial.updatedAt)}">更新于 ${escape(time(trial.updatedAt))}</time>` : '<strong>公开试排</strong>';
        bar = `<div>${version}</div><div class="trial-quick">
          ${trial?button('copy','复制链接'):''}${button('refresh',loading?'读取中…':'刷新',false,loading)}</div>`;
        hint = '约 30 秒自动更新，正式阵容不变。';
        actions.innerHTML = publicActions(page);
      }
      const empty = loading ? '正在读取试排…' : page.error ? '暂时无法显示试排' : '这支球队还没有同步试排';
      const count = (draft||trial)?.bench.length || 0;
      sheet.innerHTML = `<div class="trial-meta">${bar}</div><div id="trial-copy" role="status"></div>
        <div class="trial-guidance"><p class="trial-help">${hint}</p>${count ? button('bench','替补 '+count+' ↓'):''}</div>` +
        (draft || trial ? field(draft||trial,page) : `<p class="trial-empty">${empty}</p>`);
      status.dataset.error = String(!!page.error || !!confirm);
      status.textContent = confirm ? '还有未同步的调整，确定放弃吗？' :
        page.note || (draft && page.pick!==null ? '已选 '+page.pick+' 号，点另一人交换，再点一次取消。' :
          page.dirty ? '本次调整尚未同步。' : '');
      if (confirm) actions.querySelector('[data-trial="keep"]').focus({preventScroll:true});
      else if (current && !current.isConnected) {
        const num = current.dataset?.trialNum;
        const next = current.id==='trial-formation' ? byId('trial-formation') :
          num ? sheet.querySelector(`[data-trial-num="${num}"]`) :
          current.dataset?.trial ? modal.querySelector(`[data-trial="${current.dataset.trial}"]:enabled`) : null;
        (next || byId('trial-title')).focus({preventScroll:true});
      }
      modal.scrollTop = oldTop;
      watch();
    }
    async function copyTrial() {
      const page = model.current();
      if (!page?.trial || page.editor) return;
      const box = byId('trial-copy'), url = trialURL(origin,page.team);
      try {
        await navigator.clipboard.writeText(url);
        if (box.isConnected && modal.open) box.textContent = '已复制试排链接，可以直接发到微信。';
      } catch {
        if (!box.isConnected || !modal.open) return;
        box.innerHTML = '<label>长按复制试排链接<input readonly type="text"></label>';
        const input = box.querySelector('input');
        input.value = url;
        input.focus();
        input.select();
      }
    }
    let trialOpener = null;
    function open() {
      if (modal.open) return;
      trialOpener = document.activeElement;
      model.open();
      modal.showModal();
      byId('trial-title').focus({preventScroll:true});
      modal.scrollTop = 0;
      watch();
    }
    function leave(cmd) {
      const page = model.current();
      if (page?.draft && page.loading) return;
      if (page?.dirty) {
        confirm = cmd;
        paint(page);
      } else if (cmd==='cancel') model.cancel();
      else {
        stopWatch();
        model.close();
        modal.close();
      }
    }
    for (const button of launchers) {
      button.hidden = false;
      button.addEventListener('click',open);
    }
    modal.addEventListener('cancel',e=>{
      e.preventDefault();
      if (confirm) { confirm = ''; paint(model.current()); }
      else leave('close');
    });
    modal.addEventListener('close',()=>{
      if (modal.open) return;
      stopWatch();
      model.close();
      sheet.replaceChildren();
      actions.replaceChildren();
      status.textContent = '';
      const prev = trialOpener;
      trialOpener = null;
      if (prev && prev.isConnected && typeof prev.focus === 'function') prev.focus({preventScroll:true});
    });
    modal.addEventListener('change',e=>{
      if (e.target.id==='trial-formation') model.adjust(e.target.value);
    });
    modal.addEventListener('click',e=>{
      const b = e.target.closest('button');
      if (!b || b.disabled || !modal.open) return;
      const {trial:cmd,trialTeam:id,trialNum:num} = b.dataset;
      if (id) { model.open(id); modal.scrollTop = 0; return; }
      if (num) { model.adjust(null,Number(num)); return; }
      switch (cmd) {
        case 'close':
        case 'cancel': leave(cmd); break;
        case 'keep': confirm = ''; paint(model.current()); break;
        case 'discard': {
          const target = confirm;
          confirm = '';
          model.cancel();
          if (target==='close') leave('close');
          break;
        }
        case 'edit':
        case 'reload': model.edit(); modal.scrollTop = 0; break;
        case 'save': model.save(); break;
        case 'copy': copyTrial(); break;
        case 'bench': {
          const bench = byId('trial-reserves');
          bench.focus({preventScroll:true});
          bench.scrollIntoView({block:'start'});
          break;
        }
        case 'refresh': model.refresh(); break;
        case 'claim': leave('close'); claim(); break;
        case 'public':
        case 'team': leave('close'); board(cmd); break;
      }
    });
    const resume = () => {
      watch();
      if (timer!==undefined) model.refresh(true);
    };
    document.addEventListener('visibilitychange',resume);
    window.addEventListener('pageshow',e=>{ if (e.persisted) resume(); });
    window.addEventListener('pagehide',stopWatch);
    window.addEventListener('offline',stopWatch);
    window.addEventListener('online',resume);
    const url = new URL(location.href);
    if (url.searchParams.get('trial')==='1' && !url.hash &&
        [...url.searchParams.keys()].every(k=>k==='team'||k==='trial')) open();
    return {identityChanged:model.identityChanged,isOpen:()=>modal.open};
  }
  return {project,rows,swap,trialURL,create,install};
});
