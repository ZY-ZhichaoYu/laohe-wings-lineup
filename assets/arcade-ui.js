(() => {
  'use strict';
  const dialog = document.createElement('dialog');
  dialog.id = 'lh-arcade';
  dialog.setAttribute('aria-labelledby','ac-title');
  dialog.innerHTML = `<header class="ac-bar">
    <button type="button" data-ac="hub" aria-label="返回游戏选择">‹ 选游戏</button>
    <h2 id="ac-title"></h2>
    <button type="button" data-ac="close" aria-label="关闭游戏">×</button>
  </header><div class="ac-body"></div>`;
  document.body.appendChild(dialog);
  const body = dialog.querySelector('.ac-body');
  const back = dialog.querySelector('[data-ac="hub"]');
  const title = dialog.querySelector('h2');
  const entry = new URL(location.href);
  const params = entry.searchParams;
  const direct = params.get('cup') === 'arcade';
  const privateEntry = params.get('open') === 'member-photo' || entry.hash.startsWith('#photo-invite=') ||
    params.get('scope') === 'team' || params.get('private') === '1' || params.get('edit') === '1' ||
    (typeof memberPhotoRequested !== 'undefined' && memberPhotoRequested);
  const store = { get:key => localStorage.getItem(key), set:(key,score) => localStorage.setItem(key,String(score)) };
  const esc = value => String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
  let session, teamName, timer, returnHref, challengeHref;
  const control = (action,text,style='',attrs='') =>
    `<button type="button" class="${style}" data-ac="${action}" ${attrs}>${text}</button>`;
  const icon = `<svg viewBox="0 0 24 24" width="21" height="21" aria-hidden="true">
    <path d="M3 12h17M13 5l7 7-7 7" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  const shareable = () => session && !session.local && !privateEntry && /^https?:$/.test(location.protocol);
  const canPoster = () => typeof window.LaoheChallengePoster?.open === 'function';
  const messageBox = '<div class="ac-message" role="status"></div>';
  function invitation() {
    if (!shareable()) return null;
    const packet = session.share();
    const url = new URL(location.origin);
    url.pathname = location.pathname;
    url.search = packet.query;
    return {title:packet.title,url:url.href};
  }
  function syncAddress() {
    const packet = invitation();
    if (!packet) return;
    if (!returnHref) {
      const previous = new URL(location.href);
      if (previous.searchParams.get('cup') === 'arcade') {
        for (const key of ['cup','game','seed','target','pool']) previous.searchParams.delete(key);
      }
      returnHref = previous.href;
    }
    // In-app browsers can forward the address bar directly. Keep it on the same challenge.
    if (challengeHref && location.href !== challengeHref) return;
    try {
      if (location.href !== packet.url) history.replaceState(history.state,'',packet.url);
      challengeHref = packet.url;
    } catch (e) {} // Some webviews disallow replacing the address. The copy action still works.
  }
  const photo = p => p.src ? `<img alt="" src="${esc(p.src)}" draggable="false">` : `<b class="ac-kit">${esc(p.num || p.role || '')}</b>`;
  const portrait = (p,style) => `<span class="ac-portrait ${style}">${photo(p)}</span>`;

  function hub(v) {
    if (v.size < 2) return `<div class="ac-empty"><h3>先凑齐两名球员</h3><p>号码和姓名填好就能玩，照片可以以后补。</p>
      ${control('close','返回球队','ac-primary')}</div>`;
    const invite = (game,art,label,help,best) => control(game,`
      <span class="ac-art">${art}</span>
      <span class="ac-intro"><b>${label}</b><span>${help}</span><em>${best ? '本机最佳 · '+best : '开一局'} ${icon}</em></span>`,'ac-ticket');
    return `<div class="ac-team">${esc(teamName)}<span>${v.size} 人</span></div>` +
      (session.local ? '' : '<div class="ac-pool" role="group" aria-label="选择出题范围">'+
        control('cup','本届','',`aria-pressed="${!v.history}"`)+control('history','历届一起玩','',`aria-pressed="${v.history}"`)+'</div>') +
      invite('memory',portrait(v.sample[0],'home') + portrait(v.sample[1],'away'),'阵容翻牌',
        `配齐 ${v.count.memory} 对，比谁步数少`,v.memoryBest) +
      invite('faces',portrait(v.sample[2],'ac-circle'),'看脸猜队友',
        `连猜 ${v.count.faces} 人，挑战全对`,v.facesBest) +
      `<p class="ac-foot">${shareable() ? '玩完可以把同一局发给朋友，比比战绩。' : '玩完把手机交给朋友，接力挑战同一局。'}</p>`;
  }
  const metric = (label,value) => `<span>${label}<b>${value}</b></span>`;
  function stats(v) {
    const memory = v.game === 'memory';
    return `<div class="ac-stats">${memory ?
      metric('已配对',v.hits+'/'+v.total) + metric('步数',v.score) :
      metric('题目',(v.turn+1)+'/'+v.total) + metric('答对',v.score)}
      ${v.target ? metric('对手',v.target) : metric(memory ? '连配' : '连对',v.streak)}</div>`;
  }
  function memory(v) {
    const cards = v.cards.map(p => {
      const status = p.up ? (p.hit ? '已配对' : '已翻开') + '，' + (p.num ? p.num + ' 号 ' : '') + p.name : '翻牌';
      const cls = p.up ? 'ac-up ' + p.kit + (p.hit ? ' ac-hit' : '') : 'ac-down';
      const face = p.up ? photo(p) + `<span class="ac-name">${esc(p.name)}</span>` :
        `<span class="ac-shirt" aria-hidden="true">${String(p.index + 1).padStart(2,'0')}</span>`;
      return control('pick',face,'ac-card ' + cls + (p.turning ? ' ac-turning' : ''),
        `data-i="${p.index}" aria-label="第 ${p.index + 1} 张，${esc(status)}" aria-disabled="${!!p.up || v.waiting}"`);
    });
    return stats(v) + `<p class="ac-note" role="status">${esc(v.note)}</p>
      <div class="ac-grid" data-count="${v.total}">${cards.join('')}</div>`;
  }
  function faces(v) {
    const options = v.options.map(o => {
      const prefix = o.state ? (o.state === 'right' ? '✓' : '×') : o.label;
      return control('answer', `<b>${prefix}</b><span>${esc(o.name)}</span>`, 'ac-answer ' + o.state,
        `data-turn="${v.turn}" data-i="${o.index}" aria-disabled="${v.answered}"`);
    });
    return stats(v) + `<div class="ac-finder"><div class="ac-face ${v.high ? 'ac-high' : ''}">${photo({src:v.src,num:v.number})}</div></div>
      <p role="status" class="ac-note ${!v.answered ? '' : v.right ? 'right' : 'wrong'}">${esc(v.note)}</p>
      <div class="ac-options">${options.join('')}</div>
      ${v.answered ? control('next',(v.turn + 1 === v.total ? '看成绩' : '下一题') + icon,'ac-primary',`data-turn="${v.turn}"`) : ''}`;
  }
  function result(v) {
    const send = !v.practice && shareable();
    const poster = send && canPoster();
    const invite = typeof navigator.share === 'function' ? '发给朋友' : '复制挑战';
    const review = v.wrong.map((p,i) => `<li data-review="${i}">${portrait(p,'away')}
      <b>${p.num ? p.num+' 号' : esc(p.role)} ${esc(p.name)}</b><span>选了 ${esc(p.guess)}</span></li>`).join('');
    return `<div class="ac-result">
      <span>${v.verdict}</span><strong>${v.result}</strong>
      <p>${v.game === 'memory' ? '配对率' : '正确率'} ${v.rate}% · 最长连中 ${v.longest} 次</p>
      <p>${v.target ? '对手 ' + v.target + ' · ' : ''}${v.best ? '本机最佳 ' + v.best : '错题重练不记入战绩'}</p>
    </div>${send ? `<div class="ac-send">${control('share',invite + icon,'ac-primary')}
      ${poster ? control('poster','生成海报','ac-retry') : ''}</div>${messageBox}` : ''}
    <div class="ac-options ${v.practice ? '' : 'ac-rounds'}">
      ${control('restart',v.practice ? '重做原题' : '原题再来','ac-outline')}
      ${v.practice ? '' : control('relay','同机换人',send ? 'ac-outline' : 'ac-primary')}
      ${control('new','换一局','ac-outline')}</div>
    ${poster ? '<div class="ac-poster-root"></div>' : ''}
    ${review ? control('practice',`重练 ${v.wrong.length} 道错题`,'ac-retry') + `<ul class="ac-wrong">${review}</ul>` : ''}`;
  }
  function render(reset=false) {
    const v = session.view();
    syncAddress();
    const active = document.activeElement;
    const keyboard = active && active.matches(':focus-visible');
    const focus = active && active.dataset;
    const previous = body.scrollTop;
    back.hidden = v.screen === 'hub';
    title.textContent = v.title;
    dialog.dataset.screen = v.screen;
    body.innerHTML = {hub,memory,faces,result}[v.screen](v) +
      (['memory','faces'].includes(v.screen) ? `<div class="ac-tools">
        ${control('restart',v.practice ? '重做原题' : '本局重来')}
        ${control('new','换一局')}
        ${!v.practice && shareable() ? control('share',typeof navigator.share === 'function' ? '邀好友同题' : '复制挑战') : ''}
        </div>${messageBox}` : '');
    body.scrollTop = reset ? 0 : previous;
    if (keyboard) {
      const selector = v.answered ? '[data-ac="next"]' : !reset && focus && focus.ac === 'pick' ?
        `[data-ac="pick"][data-i="${Number(focus.i)}"]` : 'button';
      const target = body.querySelector(selector);
      if (target) target.focus({preventScroll:true});
    }
  }
  function open(game='hub', seed, target, pool) {
    clearTimeout(timer);
    const studio = window.TeamStudio;
    let players, localId = null;
    if (studio || document.getElementById('studio-shell')) {
      const team = studio && studio.current() || {};
      teamName = team.name || '我的球队';
      localId = team.id || 'empty';
      const localImage = src => /^data:image\/(?:jpeg|webp|png);base64,/i.test(src) ? src : '';
      players = (team.players || []).map(p => ({
        name:p.name,num:p.num,home:localImage(p.home),away:localImage(p.away)
      }));
    } else {
      teamName = '老和山足球';
      const previews = location.protocol === 'file:' ? {} : window.LAOHE_PORTRAIT_PREVIEWS || {};
      players = window.LaohePenalty.roster(window.LaoheCompetition,window.LAOHE_PLAYER_DATA)
        .map(p => ({num:p.num,name:p.name,home:previews[p.home] || p.home,away:previews[p.src] || p.src}));
      if (pool==='history') {
        const master=window.LAOHE_PLAYER_DATA;
        const old=window.LaoheCompetition.buildPlayerData('legacy-11',master);
        for (const p of [...old.starters,...old.bench,...old.legends,...master.alumni,old.coach,old.manager]) {
          players.push({name:p.name,num:p.num,role:p.role,jersey:p.jerseyCard,
            home:previews[p.avatarHome] || p.avatarHome,away:previews[p.avatarAway] || p.avatarAway});
        }
      }
    }
    session = new window.LaoheArcade.Session(players,{ game,seed,target,pool },store,localId);
    dialog.classList.toggle('ac-local',session.local);
    render(true);
    if (!dialog.open) dialog.showModal();
  }
  async function share() {
    const packet = invitation();
    const message = body.querySelector('.ac-message');
    if (!packet || !message || session.practice) return;
    const text = packet.title + '\n' + packet.url;
    if (typeof navigator.share === 'function') {
      try { await navigator.share({...packet,text:packet.title}); return; }
      catch (e) { if (e.name === 'AbortError') return; }
    }
    if (!body.contains(message)) return;
    try {
      await navigator.clipboard.writeText(text);
      if (!body.contains(message)) return;
      message.textContent = '已复制挑战，粘贴给朋友就能玩';
    } catch (e) {
      if (!body.contains(message)) return;
      const field = document.createElement('textarea');
      field.readOnly = true;
      field.value = text;
      field.setAttribute('aria-label','同局挑战和链接，长按复制');
      message.textContent = '长按下方文字复制，粘贴给微信好友';
      message.appendChild(field);
      field.style.height = Math.min(field.scrollHeight + 2,240) + 'px';
      try { field.select(); field.setSelectionRange(0,text.length); } catch (e) {}
    }
    message.scrollIntoView({block:'nearest'});
  }
  async function poster(button) {
    const root = body.querySelector('.ac-poster-root');
    const packet = invitation();
    if (!packet || !root || !canPoster() || session.screen !== 'result' || session.practice || button.disabled) return;
    const message = body.querySelector('.ac-message');
    message.textContent = '';
    button.disabled = true;
    try {
      await window.LaoheChallengePoster.open({...packet,root,
        mode:session.game === 'memory' ? 'pairs' : 'faces',score:session.score,total:session.total,
        pool:session.history ? 'history' : 'current'});
    } catch (e) {
      if (body.contains(root)) message.textContent = '暂时无法生成海报，可以直接把挑战发给朋友';
    } finally { button.disabled = false; }
  }

  dialog.addEventListener('click',event => {
    const button = event.target.closest('[data-ac]');
    if (!button || !session) return;
    const { ac,i,turn } = button.dataset;
    if (ac === 'close') { dialog.close(); return; }
    if (ac === 'share') { share(); return; }
    if (ac === 'poster') { poster(button); return; }
    if (!session.local && (ac==='history' || ac==='cup')) { open('hub',null,null,ac); return; }
    if (!session.act(ac,Number(i),Number(turn))) return;
    clearTimeout(timer);
    render(ac !== 'pick' && ac !== 'answer');
    if (session.waiting) {
      timer = setTimeout(() => {
        if (session && session.act('settle')) render(session.screen === 'result');
      },session.streak ? 390 : 950);
    }
  });
  dialog.addEventListener('error',event => {
    const img = event.target;
    if (session && img.tagName === 'IMG' && body.contains(img) && !img.closest('.ac-poster-root')) {
      session.broken.add(img.getAttribute('src'));
      // A slow review image must not discard an open poster or a selected challenge link.
      const item = img.closest('[data-review]');
      if (session.screen === 'result' && item) {
        img.parentElement.innerHTML = photo(session.view().wrong[item.dataset.review]);
        return;
      }
      render();
    }
  },true);
  dialog.addEventListener('close',() => {
    if (dialog.open) return;
    clearTimeout(timer);
    body.replaceChildren();
    session = null;
    if (returnHref && location.href === challengeHref) {
      try { history.replaceState(history.state,'',returnHref); } catch (e) {}
    }
    returnHref = challengeHref = '';
  });
  document.addEventListener('click',event => {
    const trigger = event.target.closest('[data-arcade]');
    if (trigger) { event.preventDefault(); open(trigger.dataset.arcade); }
  });
  window.LaoheArcadeUI = {open};
  if (direct && !window.TeamStudio && !document.getElementById('studio-shell') && !privateEntry) {
    open(params.get('game'),params.get('seed'),params.get('target'),params.get('pool'));
  }
})();
