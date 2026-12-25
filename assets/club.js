/* Club accounts are scoped to the CloudBase origin. The board and private
 * drafts live only in this closure, never inside a lineup, export or poster. */
window.LaoheClub = (() => {
  'use strict';
  const origin = 'https://laohe-wings-lineup-d3cz65831519b-1429692601.tcloudbaseapp.com';
  const official = location.origin === origin;
  const byId = id => document.getElementById(id);
  const dialog = byId('club-dialog');
  const board = byId('club-board');
  const inside = byId('club-dialog-body');
  const feed = byId('club-feed');
  const composer = byId('club-composer');
  const toolbar = byId('club-switch');
  const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({
    '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'
  })[c]);
  const random = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), a => a.toString(16).padStart(2,'0')).join('');
  const action = (name, label, extra = '') =>
    `<button type="button" data-do="${name}" ${extra}>${escape(label)}</button>`;
  const primary = (name,label) => action(name,label,'class="club-primary"');
  const time = s => {
    const date = new Date(s);
    return Number.isFinite(date.valueOf()) ? date.toLocaleString('zh-CN',
      {month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false}) : '';
  };
  const messages = {
    ACCOUNT_REQUIRED:'请先登录球队账号。', LOGIN_REQUIRED:'登录已失效，请重新登录。', NEED_NICKNAME:'请先确认球队昵称。',
    NICKNAME:'昵称限 1 至 18 字，至少含一个文字或数字。请勿使用认证标记、职务或联系方式。',
    AVATAR:'请换一张 JPG、PNG 或 WebP 图片，原图不超过 12 MB。',
    SLOW_DOWN:'操作有点频繁，一分钟后再试。',
    GUEST_EXPIRED:'访客身份暂时无法确认，请刷新后再试。',
    MEMBERS_ONLY:'队内区仅对本队已认证队员和队长开放。', FORBIDDEN:'你没有这项操作权限。',
    INVALID:'请检查填写的内容，刷新后重试。', MISSING:'内容已变动，请刷新后查看。',
    TEXT:'请写下 1 至 360 个字。', RATING:'选好球员后，请打 1 至 5 分。', TARGET:'请重新选择球员。',
    OCCUPIED:'这名球员已被认领，请私下联系管理员或本队队长核对。', ALREADY_CLAIMED:'你已有认领记录，请先核对当前状态。',
    NO_CLAIM:'申请已处理或已撤回，请刷新。', ALREADY_RATED:'本场已给这名球员打过分。去原评价点“修改”即可更新。',
    PHOTO:'球迷区可发最多 6 张 JPG、PNG、WebP 或 GIF 图片。队内区只发文字。',
    REPLY_LIMIT:'这条讨论已满 80 条回复，请另开一条留言。', QUEUE_FULL:'待审核内容较多，请稍后再试。',
    PAUSED:'球队暂停了新发言，已有内容仍可查看。', HIDDEN:'这条内容已由队长处理。',
    UNAVAILABLE:'球队服务暂时没有响应，请稍后重试。', SESSION:'账号已切换，请重新打开球队看台。'
  };
  const problem = code => Object.assign(new Error('club'),{clubCode:code});
  let team, ready = false, auth = null, sessionId = '', state = null, scope = 'public';
  let items = [], cursor = '', reading = 0, sending = false, accountChanged = false;
  let accountSignal, historyReady = false, visitorId = '', trial, dialogOpener = null;
  const avatars = new Map();
  // A private draft never follows the author into the public tab.
  const drafts = new Map();
  function tell(msg = '', bad = false, modal = dialog.open) {
    const p = byId(modal ? 'club-dialog-status' : 'club-board-status');
    p.textContent = msg;
    p.dataset.error = String(bad);
  }
  function errorMessage(e) {
    return messages[e?.clubCode] || '连接暂时中断，请重试。';
  }
  function show(title, html, focus) {
    if (!dialog.open) dialogOpener = document.activeElement;
    byId('club-dialog-title').textContent = title;
    inside.innerHTML = html;
    loadPhotos(inside);
    tell('',false,true);
    if (!dialog.open) dialog.showModal();
    dialog.scrollTop = 0;
    (focus && inside.querySelector(focus) || byId('club-dialog-title')).focus({preventScroll:true});
  }
  function label(person) {
    return [person.num != null ? person.num+' 号' : '',person.name,
      person.role !== '球员' ? person.role : ''].filter(Boolean).join(' · ');
  }
  const teamName = id => ({'wings-8':'老和山之翼','zhiyin-8':'老和山只因','legacy-11':'十一人制'})[id] || '';
  function portrait(person, src = person.avatar ?? avatars.get(person.code)) {
    return src && /^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(src)
      ? `<img class="club-avatar" src="${escape(src)}" alt="" decoding="async">`
      : `<span class="club-avatar" aria-hidden="true">${escape(Array.from(person.nickname || '球')[0])}</span>`;
  }
  function author(person, clickable = true) {
    const name = escape(person.nickname);
    const code = clickable ? action('profile',person.code,`data-code="${escape(person.code)}" class="club-code"`)
      : `<span class="club-code">${escape(person.code)}</span>`;
    const source = ({wechat:'微信登录',guest:'访客',account:'网站账号'})[person.source] || '球迷';
    const badge = person.badge ? `<span class="club-badge">认证队员 · ${escape(teamName(person.badge.team))} · ${escape(label(person.badge))}</span>` : '';
    return `<span class="club-byline">${portrait(person)}<strong>${name}</strong><span class="club-fan">${source}</span>${code}${badge}</span>`;
  }
  function link(mode = 'login', text = '去腾讯云正式站登录') {
    return `<a class="club-primary" href="${origin}/?team=${encodeURIComponent(team)}&amp;club=${mode}" referrerpolicy="no-referrer">${text}</a>`;
  }
  const options = (members = state.members) => members.map(p =>
    `<option value="${escape(p.person)}">${escape(label(p))}</option>`).join('');
  const score = value => [5,4,3,2,1].map(n =>
    `<option value="${n}" ${value===n?'selected':''}>${n} 分</option>`).join('');
  const audience = () => scope === 'team' ? '仅本队认证队员和队长可见' : '公开，任何人可见';
  const signature = () => `<div class="club-signature">${author(state.me,false)}<small>${audience()}</small></div>`;
  function markButtons() {
    byId('club-account-btn').textContent = !official ? '球队账号' : state?.me ? '我的账号' : state?.signedIn ? '设置昵称' : '球队登录';
    byId('club-who').textContent = state?.me ? state.me.nickname+' · 我的账号' : byId('club-account-btn').textContent;
    trial?.identityChanged();
  }
  function forget() {
    ++reading;
    state = null;
    sessionId = '';
    visitorId = '';
    avatars.clear();
    items = [];
    cursor = '';
    scope = 'public';
    drafts.clear();
    composer.replaceChildren();
    feed.replaceChildren();
    toolbar.hidden = true;
    if (dialog.open) dialog.close();
    inside.replaceChildren();
    markButtons();
  }
  async function currentSession() {
    const result = await auth.getSession();
    if (result?.error) throw problem('LOGIN_REQUIRED');
    return result?.data?.session;
  }
  function identities(session) {
    const user = session?.user;
    return {
      member:user?.is_anonymous === false ? user.id : '',
      guest:user?.is_anonymous === true && session.access_token ? user.id : ''
    };
  }
  async function visitorRequest(data, session) {
    const endpoint = 'https://laohe-wings-lineup-d3cz65831519b-1429692601.ap-shanghai.app.tcloudbase.com/api/publishLineup';
    if (!official || session?.user?.is_anonymous !== true || session.user.id !== visitorId ||
        !session.access_token || CLOUDBASE_CONFIG.publishHttpPath !== endpoint) throw problem('GUEST_EXPIRED');
    const response = await fetch(endpoint,{
      method:'POST', credentials:'omit', redirect:'error', referrerPolicy:'no-referrer',
      headers:{'Content-Type':'application/json', Authorization:'Bearer '+session.access_token},
      body:JSON.stringify({...data,action:'clubGuest'})
    });
    if (!response.ok) throw problem('GUEST_EXPIRED');
    return normalizePublishResult(await response.json());
  }
  // Public reads can work while the account SDK is starting or unavailable.
  // Never forward an invitation, browser session or page query string.
  async function publicRead(op, id, before='') {
    if (!official || !teamName(id) || !['getTrial','feed'].includes(op)) throw problem('FORBIDDEN');
    const data = {action:'clubPublic',op,team:id};
    if (op==='feed') Object.assign(data,{scope:'public',before});
    const result = await callPublishHttp(data);
    if (!result?.ok) throw problem(result?.code||'UNAVAILABLE');
    return result;
  }
  async function request(op, payload = {}) {
    const data = { team, op, ...payload };
    let result;
    const expected = sessionId;
    const expectedVisitor = visitorId;
    const session = await currentSession();
    const actor = identities(session);
    if (expected !== sessionId || expectedVisitor !== visitorId) throw problem('SESSION');
    if (actor.member !== expected || actor.guest !== expectedVisitor) { forget(); throw problem('SESSION'); }
    if (expected) {
      const r = await cloudSyncState.app.callFunction({
        name:CLOUDBASE_CONFIG.publishFunction, data:{ action:'club', ...data }
      });
      result = r.result;
    } else if (expectedVisitor && (op==='hello' || state?.visitor)) {
      try {
        result = await visitorRequest(data,session);
        if (op==='hello' && !result?.visitor) throw problem('GUEST_EXPIRED');
      } catch (error) {
        if (op!=='hello' || state?.me) throw error;
        result = await callPublishHttp({ action:'clubPublic', ...data });
      }
    } else {
      if (!['hello','profile','feed'].includes(op)) throw problem('LOGIN_REQUIRED');
      result = await callPublishHttp({ action:'clubPublic', ...data });
    }
    if (op==='trialForEdit' || op==='saveTrial') {
      const current = identities(await currentSession());
      if (current.member !== expected || !expected) throw problem('SESSION');
    }
    if (expected !== sessionId || expectedVisitor !== visitorId) throw problem('SESSION');
    if (!result?.ok) throw problem(result?.code || 'UNAVAILABLE');
    return result;
  }
  async function loadAccount() {
    const {member,guest} = identities(await currentSession());
    if (sessionId !== member || visitorId !== guest) forget();
    sessionId = member;
    visitorId = guest;
    const result = await request('hello');
    if (result.signedIn !== !!member) throw problem('LOGIN_REQUIRED');
    const hadTeamAccess = !!state?.teamReader;
    state = result;
    markButtons();
    byId('club-season').textContent = state.label;
    if (!state.teamReader) {
      drafts.delete('team');
      if (scope === 'team') {
        if (dialog.open && inside.querySelector('#club-response')) dialog.close();
        composer.replaceChildren();
        feed.replaceChildren();
        items = [];
        // Keep a locked team tab locked while a request is pending. A
        // revoked reader still drops the private view and its entire draft.
        if (hadTeamAccess) scope = 'public';
        else paintComposer();
      }
    }
  }
  function goBoard() {
    if (dialog.open) dialog.close();
    setMobileWorkspaceView('community');
    if (location.hash !== '#club-board') location.hash = 'club-board';
    requestAnimationFrame(() => {
      board.focus({preventScroll:true});
      board.scrollIntoView({block:'start'});
    });
  }

  function loginForm() {
    show('球队登录',`
      <form id="club-login" class="club-stack" autocomplete="on">
        ${state?.me ? '<p>切换到网站账号后，原访客短号和发言不会转移。请先确认你已完成修改。</p>' :
          `<div class="club-invite"><h3>群里怎么叫你？</h3>
          <p>用朋友熟悉的头像和昵称，直接在公开区留言。</p>
          ${primary('guest','以访客身份发言')}</div>`}
        <h3>已有网站账号</h3>
        <label>用户名<input id="club-username" type="text" required maxlength="64" autocomplete="username" autocapitalize="off" spellcheck="false"></label>
        <label>密码<input id="club-password" type="password" required autocomplete="current-password"></label>
        <button type="submit" class="club-primary">登录</button>
        <small>网站账号由领队开通或重置。看阵容、玩点球无需登录。</small>
        ${action('close','先逛逛')}
      </form>`,'#club-username');
  }
  function nameForm() {
    const guest = !sessionId;
    show(state.me ? '修改公开资料' : '你想让队友怎么叫你？',`
      <form id="club-nickname" class="club-stack">
        <p>头像、昵称和固定短号会公开显示。建议和微信群里保持一致，方便朋友认出你。</p>
        <div class="club-edit-portrait">
          <span id="club-face">${portrait(state.me || {},state.me?.avatar || '')}</span>
          <div>${action('avatar','选择头像')}${action('clear-avatar','移除','class="club-quiet" '+(state.me?.avatar?'':'hidden'))}
          <input type="file" hidden id="club-avatar-file" accept="image/jpeg,image/png,image/webp" aria-label="选择公开头像">
          <small>可选，只保存裁好的小图</small></div>
        </div>
        <label>球队昵称<input id="club-nick" type="text" autocomplete="off" maxlength="18" required
          value="${escape(state.me?.nickname)}" placeholder="例如 看台小王"></label>
        <small>请勿填写登录名或联系方式。头像更新后所有发言同步换图，旧发言保留原昵称。</small>
        ${guest?'<small>访客身份只在当前浏览器内有效。清空缓存、切换账号或换手机后，可能无法再修改原发言。</small>':''}
        <button type="submit" class="club-primary">${state.me?'保存公开资料':'确认昵称，领取短号'}</button>
        ${state.me?action('account','返回账号'):guest?action('account','返回'):action('logout','退出登录')}
      </form>`,'#club-nick');
  }
  function setAvatar(form,src) {
    if (!form.isConnected) return;
    form.avatar = src;
    byId('club-face').innerHTML = portrait({ nickname:byId('club-nick').value },src);
    form.querySelector('[data-do=clear-avatar]').hidden = !src;
  }
  async function chooseAvatar(field) {
    const file = field.files?.[0];
    if (!file) return;
    field.value = '';
    if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size > 12*1024*1024) throw problem('AVATAR');
    const url = URL.createObjectURL(file);
    try {
      const image = new Image();
      await new Promise((resolve,reject)=>{
        image.onload = resolve;
        image.onerror = ()=>reject(problem('AVATAR'));
        image.src = url;
      });
      const {naturalWidth:w,naturalHeight:h} = image;
      const size = Math.min(w,h);
      if (!size || w*h > 48000000) throw problem('AVATAR');
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 96;
      const ctx = canvas.getContext('2d',{alpha:false});
      ctx.fillStyle = '#fff';
      ctx.fillRect(0,0,96,96);
      ctx.drawImage(image,(w-size)/2,(h-size)/2,size,size,0,0,96,96);
      const src = canvas.toDataURL('image/jpeg',.78);
      if (src.length>16408 || !src.startsWith('data:image/jpeg;base64,')) throw problem('AVATAR');
      setAvatar(field.form,src);
    } finally { URL.revokeObjectURL(url); }
  }
  function account() {
    if (!official) {
      show('球队账号',`<div class="club-stack"><p>在腾讯云正式站登录，就能和队友讨论比赛。这里可以继续看阵容和玩点球。</p>${link()}</div>`);
    } else if (!ready) {
      show('球队账号','<p>正在连接球队服务，请稍等。</p>');
    } else if (!state && !auth) {
      show('连接未完成',`<div class="club-stack"><p>暂时无法连接球队服务，请刷新后再试。</p>${action('reload','刷新页面')}</div>`);
    } else if (!sessionId && !state?.me) {
      loginForm();
    } else if (!state) {
      show('球队账号',`<div class="club-stack"><p>暂时读不到账号资料。</p>${action('retry','重新连接')}${action('logout','退出登录')}</div>`);
    } else if (!state.me) nameForm();
    else {
      const { me, pending } = state;
      const status = state.visitor
        ? `<p>可在公开区留言、回复和评分。访客短号仅限这个浏览器，清空缓存后可能无法找回。</p>${action('sign-in','换用网站账号')}`
        : me.badge
        ? `${me.badge.team===team && state.teamReader ? primary('enter-team','进入本队讨论') :
             `<p>已认证${escape(teamName(me.badge.team))}。请先切换到这支球队，再打开队内区。</p>`}
            <small>需要换队或更正身份，请联系管理员或本队队长。</small>`
        : pending ? `<div><h3>等待核实 · ${escape(teamName(pending.team))}</h3>
            <p>${escape(label(pending))}</p>
            <p>请把上方短号私发给管理员或本队队长。通过后就能调整本队试排、进入队内讨论。</p></div>
            <div class="club-actions">${primary('check-claim','刷新申请进度')}${action('cancel-claim','撤回认领')}</div>`
          : `<p>公开区可以直接发言。管理员或本队队长核实身份后，你可以调整本队试排并参与队内讨论。</p>${action('claim','认领队员身份')}`;
      show('我的球队账号',`
        <div class="club-stack">
          <div class="club-pass">${author(me,false)}
            ${state.signedIn ? `<div class="club-actions">${action('copy-code','复制短号')}<small role="status" id="club-copy-status"></small></div>` : ''}
            <small>固定短号用于核对身份，不能用来登录。</small></div>
          <div class="club-actions">${primary('board','去球队看台')}${action('rename','改头像和昵称')}</div>
          ${status}
          ${state.captain ? primary('pending','队长审核 · '+teamName(team)) : ''}
          ${state.visitor ? action('leave','退出访客身份','class="club-quiet"') : action('logout','退出登录','class="club-quiet"')}
        </div>`);
    }
  }
  async function copyOwnCode() {
    const code = state?.me?.code;
    const status = byId('club-copy-status');
    if (!state?.signedIn || !code || !status) return;
    try {
      await navigator.clipboard.writeText(code);
      status.textContent = '已复制短号';
    } catch {
      status.textContent = '请长按或选中短号复制';
      const field = document.createElement('input');
      field.readOnly = true;
      field.value = code;
      field.setAttribute('aria-label','手动复制我的球队短号');
      status.appendChild(field);
      field.select();
    }
  }
  async function refreshClaim() {
    const panel = inside.querySelector('[data-do="check-claim"]');
    keepDraft();
    await loadAccount();
    if (dialog.open && panel?.isConnected) {
      account();
      tell(state.pending ? '申请仍在等待核实。' : state.me?.badge ?
        '已通过认证。' : '当前没有待核实的申请，可以联系管理员核对。');
    }
    await refresh();
  }
  function claimForm() {
    show('认领队员身份',`
      <form id="club-claim" class="club-stack">
        <label>届次与球队<select id="club-team">${['wings-8','zhiyin-8','legacy-11'].map(id =>
          `<option value="${id}" ${id===team?'selected':''}>${id==='legacy-11'?'历史阵容':'星辰杯'} · ${teamName(id)}</option>`).join('')}</select></label>
        <label>选择本人<select id="club-person" required><option value="">请核对姓名和号码</option>${options()}</select></label>
        <p>提交后，把短号 ${escape(state.me.code)} 私发给管理员或本队队长。通过后，名片和新发言会显示你的姓名、球队和号码。</p>
        <button type="submit" class="club-primary">提交申请</button>${action('account','返回账号')}
      </form>`);
  }
  async function reviewQueue() {
    const result = await request('pending');
    const requests = result.claims.map(item => `<article>
      <h3>${escape(label(item.player))}</h3><p>${escape(item.nickname)} · ${escape(item.code)}</p>
      <div class="club-actions">${item.code===state.me.code ? '请由其他管理员或本队队长核实' :
        action('decision','确认本人',`data-choice="approve" data-request="${escape(item.id)}" data-code="${escape(item.code)}"`) +
        action('decision','拒绝',`data-choice="reject" data-request="${escape(item.id)}" data-code="${escape(item.code)}"`)}</div>
    </article>`).join('');
    const reports = result.reports.map(r => {
      const attrs = `data-id="${escape(r.id)}" data-reply="${escape(r.reply||'')}" data-scope="${escape(r.scope)}"`;
      return `<article>${author(r.author,false)}<p>${escape(r.text||'图片或评分')}</p>${attachments(r.photos)}
        <div class="club-actions">${action('moderate','隐藏内容',attrs)}${action('dismiss','保留内容',attrs)}</div></article>`;
    }).join('');
    show('队长审核',`<div class="club-stack">
      <small>${escape(state.label)} · 请在线下核对本人和短号后再批准。</small>
      <h3>身份认领</h3>${requests||'<p>暂无申请。</p>'}
      <h3>内容举报</h3>${reports||'<p>暂无举报。</p>'}${action('account','返回账号')}</div>`);
  }

  function attachments(list = []) {
    if (!list.length) return '';
    return '<div class="club-photos">'+list.map((id,i) =>
      `<button type="button" data-do="photo" data-file="${escape(id)}" aria-label="查看第 ${i+1} 张图">加载中…</button>`
    ).join('')+'</div>';
  }
  function loadPhotos(container) {
    for (const button of container.querySelectorAll('[data-file]')) {
      const id = button.dataset.file;
      const cached = cloudImageUrlCache.get(id);
      const src = isCloudImageUrlFresh(cached) ? Promise.resolve(cached.url) : getFreshCloudImageUrl(id);
      src.then(url => {
        if (!button.isConnected) return;
        if (!url) { button.textContent = '重新加载'; return; }
        const img = new Image();
        img.alt = '公开图片';
        img.referrerPolicy = 'no-referrer';
        img.loading = 'lazy';
        img.decoding = 'async';
        img.onerror = () => { button.textContent = '重新加载'; };
        img.src = url;
        button.replaceChildren(img);
      }).catch(() => { if (button.isConnected) button.textContent = '重新加载'; });
    }
  }
  function fileInput() {
    if (state.visitor) return '<small>访客可发文字和评分。</small>';
    return scope === 'public'
      ? `<label class="club-files">公开图片（最多 6 张）<input type="file" multiple accept="image/jpeg,image/png,image/webp,image/gif"></label>`
      : '<small>保护队内隐私，这里只发文字。</small>';
  }
  function keepDraft() {
    const form = byId('club-post');
    if (form && state?.me && form.dataset.audience === scope && form.dataset.owner === state.me.code) {
      drafts.set(scope, form);
    }
  }
  function paintComposer() {
    toolbar.hidden = false;
    byId('club-history').hidden = scope === 'team';
    toolbar.querySelectorAll('[aria-pressed]').forEach(button => {
      button.setAttribute('aria-pressed',String(button.dataset.do === scope));
    });
    if (!state.me || (scope === 'team' && !state.teamReader)) {
      const privateArea = scope === 'team';
      const label = !state.signedIn ? '登录网站账号' : !state.me ? '设置昵称' : state.pending ?
        '查看认领进度' : state.me.badge ? '查看已认证球队' : '认领队员身份';
      const target = state.visitor && state.me ? 'sign-in' :
        state.signedIn && state.me && !state.me.badge && !state.pending ? 'claim' : 'account';
      composer.innerHTML = `<div class="club-welcome">
        <div><h3>${privateArea?'队内讨论':'来聊聊这场球'}</h3>
        <p>${privateArea?'仅本队已认证队员和队长可读写。':'选个熟悉的头像和昵称就能留言、回复和打分。'}</p></div>
        <div class="club-actions">${!privateArea && !state.signedIn ? primary('guest','访客发言') : ''}
        ${action(target,label)}</div></div>`;
      return;
    }
    if (state.paused) { composer.innerHTML='<p>暂时停止新发言，已有内容仍可查看。</p>'; return; }
    const saved = drafts.get(scope);
    if (saved && saved.dataset.owner === state.me.code) {
      saved.querySelector('.club-signature').outerHTML = signature();
      composer.replaceChildren(saved);
      drafts.delete(scope);
      return;
    }
    composer.innerHTML = `<form id="club-post" class="club-stack" data-audience="${scope}" data-owner="${escape(state.me.code)}">
      ${signature()}
      <div class="club-target">
        <label>留言或评价<select id="club-kind"><option value="">给球队留言</option>${options()}</select></label>
        <label id="club-rating-box" hidden>给球员打分<select id="club-rating">${score(5)}</select></label>
      </div>
      <label class="club-write"><span class="club-sr">留言或评价</span>
        <textarea maxlength="360" id="club-text" rows="3" placeholder="${scope==='public'?'今天哪一球，值得再看一遍？':'写下给队友的建议…'}"></textarea>
      </label>
      <div class="club-actions">${fileInput()}<button type="submit" class="club-primary">发布留言</button></div>
    </form>`;
  }
  function controls(item,thread,reply) {
    if (!state?.me || state.paused) return '';
    const attrs = `data-id="${escape(thread.id)}" data-reply="${reply?escape(item.id):''}"`;
    return `<div class="club-tools">
      ${!reply?action('reply','回复',attrs):''}
      ${item.mine ? action('edit','修改',attrs)+action('remove','删除',attrs) : action('report','举报',attrs)}
      ${!item.mine&&state.captain ? action('remove','隐藏',attrs) : ''}
    </div>`;
  }
  function entry(item,thread=item,reply=false) {
    return `<article class="${reply?'club-response':'club-entry'}">
      <div class="club-topline">${author(item.author,!!state)}<time>${escape(time(item.created))}${item.edited?' · 已修改':''}</time></div>
      ${item.target ? `<h3 class="club-player">${escape(label(item.target))}<em>${item.rating} 分</em></h3>`:''}
      ${item.text?`<p class="club-content">${escape(item.text)}</p>`:''}
      ${attachments(item.photos)}
      ${controls(item,thread,reply)}
      ${reply?'':item.replies.map(x=>entry(x,thread,true)).join('')}
    </article>`;
  }
  function paintFeed() {
    feed.innerHTML = (items.length ? items.map(i=>entry(i)).join('')
      : `<div class="club-empty"><strong>${scope==='public'?'还没有公开留言':'还没有队内留言'}</strong>
         <p>${scope==='public'?'从一句“好球”开始吧。':'把下一场想试的配合写给队友。'}</p></div>`)
      + (cursor ? action('more','加载更早的发言','class="club-more"') : '');
    loadPhotos(feed);
  }
  async function refresh(more = false, redraw = true) {
    const serial = ++reading;
    if (!state && (!official || scope!=='public')) return;
    if (redraw && state) paintComposer();
    if (!more) {
      feed.replaceChildren();
      items = [];
      cursor = '';
    }
    if (scope === 'team' && !state.teamReader) { tell('',false,false); return; }
    tell('正在读发言…',false,false);
    try {
      const next = state ? await request('feed',{scope,before:cursor}) : await publicRead('feed',team,cursor);
      if (serial !== reading) return;
      if (!more) avatars.clear();
      for (const [code,uri] of Object.entries(next.avatars || {})) avatars.set(code,uri);
      const known = new Set(items.map(i=>i.id));
      items.push(...next.items.filter(i=>!known.has(i.id)));
      cursor = next.before;
      paintFeed();
      tell('',false,false);
    } catch (e) {
      if (serial !== reading) return;
      if (['MEMBERS_ONLY','LOGIN_REQUIRED','SESSION'].includes(e.clubCode)) {
        feed.replaceChildren();
        items = [];
        if (state) { state.teamReader = false; paintComposer(); }
      }
      tell(errorMessage(e),true,false);
    }
  }

  // Old snapshots remain immutable here. Deliberately omit device details,
  // network information and any suggestion that a matching nickname owns them.
  function historyChanged() {
    if (!historyReady) return;
    const section = byId('club-history');
    const open = section.querySelector('details')?.open || false;
    const rows = REVIEWS_DATA || [];
    if (!rows.length) { section.replaceChildren(); return; }
    const old = (row,parent) => {
      const name = row.reviewerName || (row.reviewerNum ? row.reviewerNum+' 号' : '旧署名');
      const relation = row.reviewerAuth === 'friend_number' && row.familiarPlayerName
        ? ' · '+row.familiarPlayerName+'的朋友' : '';
      const remove = official && canEdit() && row.id && (!parent || parent.id)
        ? action('remove-old',parent?'删除历史回复':'删除历史评价',
          `class="club-quiet" data-id="${escape(parent?parent.id:row.id)}" data-reply="${escape(parent?row.id:'')}"`) : '';
      return `<div class="club-legacy-item">
        <strong>${escape(name+relation)}</strong> <small>历史发言，身份未核验 · ${escape(time(row.createdAt))}</small>
        <p class="club-content">${escape(row.comment||'')}</p>
        ${renderReviewAttachmentsHtml(row.attachments)}
        ${remove}
      </div>`;
    };
    section.innerHTML = `<details ${open?'open':''}><summary>历史评价 · ${rows.length} 条</summary>
      ${rows.map(row=>`<article><h3>${escape(row.targetName)} · ${escape(row.rating)} 分</h3>
        ${old(row)}${(row.replies||[]).map(r=>`<div class="club-response">${old(r,row)}</div>`).join('')}</article>`).join('')}
    </details>`;
  }

  function existing(data) {
    const thread = items.find(i => i.id===data.id);
    const item = data.reply ? thread?.replies.find(r=>r.id===data.reply) : thread;
    if (!item) throw problem('MISSING');
    return item;
  }
  function respond(data) {
    const item = existing(data);
    const edit = data.do === 'edit';
    const text = edit ? item.text : '';
    const subject = item.author.nickname + (item.target?' · '+label(item.target):'');
    const credit = edit ? `<div class="club-signature">${author(item.author,false)}<small>保留原署名 · ${audience()}</small></div>` : signature();
    show(edit?'修改发言':'回复 '+subject,`
      <form id="club-response" class="club-stack" data-type="${data.do}" data-id="${escape(data.id)}" data-reply="${escape(data.reply)}" data-audience="${scope}" data-owner="${escape(state.me.code)}">
        ${credit}
        ${edit && item.rating ? `<label>评分<select id="club-edit-rating">${score(item.rating)}</select></label>`:''}
        <label>${edit?'修改内容':'回复内容'}<textarea id="club-response-text" rows="4" maxlength="360">${escape(text)}</textarea></label>
        ${edit?'':fileInput()}
        <button class="club-primary" type="submit">${edit?'保存修改':'发布回复'}</button>
      </form>`,'textarea');
  }
  async function images(form) {
    const files = Array.from(form.querySelector('[type=file]')?.files || []);
    if (!files.length) return [];
    if (files.length>6 || scope!=='public'||files.some(f=>!/^image\/(png|gif|jpeg|webp)$/.test(f.type))) throw problem('PHOTO');
    if (form.photoIds) return form.photoIds;
    const ids = [];
    for (const file of files) {
      tell(`正在上传公开图片 ${ids.length+1} / ${files.length}`);
      const result = await uploadReviewImageAttachment(file,{num:'club',name:random(),field:'image'});
      const ref = parseCloudImageReference(result?.src);
      if (!ref?.fileID) throw problem('PHOTO');
      ids.push(ref.fileID);
    }
    form.photoIds = ids;
    return ids;
  }

  async function saveMessage(form) {
    if (form.dataset.audience !== scope || form.dataset.owner !== state?.me?.code) throw problem('SESSION');
    const post = form.id === 'club-post';
    const op = post ? 'post' : form.dataset.type;
    const data = {
      scope, text:form.querySelector('textarea').value.trim(),
      nonce:form.dataset.nonce ||= random()
    };
    if (post) {
      data.person = byId('club-kind').value;
      data.rating = data.person ? Number(byId('club-rating').value) : 0;
    } else {
      data.id = form.dataset.id;
      data.reply = form.dataset.reply;
      data.rating = Number(byId('club-edit-rating')?.value || 0);
    }
    const pendingFiles = op !== 'edit' && (form.photoIds?.length || form.querySelector('input[type=file]')?.files?.length || 0);
    if (!data.text && !data.rating && !pendingFiles) throw problem('TEXT');
    if (op !== 'edit') data.photos = await images(form);
    await request(op, data);
    if (post) paintComposer();
    else dialog.close();
    await refresh(false,false);
    if (!byId('club-board-status').textContent) tell(op==='edit'?'已保存修改。':op==='reply'?'回复已发布。':'发言已发布。',false,false);
  }

  async function signIn() {
    const username = byId('club-username').value.trim();
    const field = byId('club-password');
    if (!username || !field.value) return tell('请输入用户名和密码。',true);
    const password = field.value;
    field.value = '';
    try {
      const result = await auth.signInWithPassword({ username, password });
      if (result?.error || !identities(await currentSession()).member) throw problem('LOGIN_REQUIRED');
    } catch {
      tell('未能登录，请检查用户名、密码和网络后再试。',true);
      field.focus();
      return;
    }
    accountSignal?.postMessage('changed');
    try {
      await loadAccount();
      account();
      void refresh();
    } catch (e) { account(); tell(errorMessage(e),true); }
  }
  async function submit(form) {
    if (form.id === 'club-login') return signIn();
    if (form.id === 'club-nickname') {
      const newAccount = !state.me;
      keepDraft();
      await request('saveProfile',{nickname:byId('club-nick').value, ...(form.avatar!==undefined?{avatar:form.avatar}:{})});
      await loadAccount();
      account();
      tell(newAccount?'短号已分配，可以去看台留言了。':'头像和昵称已更新。');
      void refresh();
    } else if (form.id === 'club-claim') {
      await request('claim',{team:byId('club-team').value,person:byId('club-person').value});
      await loadAccount();
      account();
      tell('认领申请已提交。');
    } else if (['club-post','club-response'].includes(form.id)) await saveMessage(form);
  }
  function confirmAction(title, text, data) {
    show(title,`<div class="club-stack"><p>${escape(text)}</p><div class="club-actions">
      ${action('close','取消')}${primary('yes',title)}</div></div>`);
    inside.querySelector('[data-do=yes]').clubAction = data;
  }
  async function confirmed(data) {
    const { id, reply, code } = data;
    if (data.do === 'leave') return click({dataset:{do:'logout'}});
    if (data.do === 'remove-old') {
      if (!official || !canEdit()) throw problem('FORBIDDEN');
      if (reply) await deleteReviewReply(id,reply);
      else await deleteReview(id);
      dialog.close();
      tell(reviewStatus.textContent,reviewStatus.classList.contains('is-error'),false);
      return;
    }
    if (data.do === 'revoke') {
      await request('revoke',{code});
      dialog.close();
      return tell('已撤销当前认证，历史署名不变。',false,false);
    }
    if (data.do === 'decision') {
      await request(data.choice,{code,request:data.request});
      return reviewQueue();
    }
    const op = data.do === 'report' ? 'report' : data.do === 'dismiss' ? 'dismiss' : 'remove';
    await request(op,{id,reply,scope:data.scope || scope});
    if (data.scope) {
      await reviewQueue();
      return refresh(false,false);
    }
    dialog.close();
    if (op==='report') tell('已交给本队队长处理。',false,false);
    else await refresh(false,false);
  }

  async function click(button) {
    const data = button.dataset;
    switch (data.do) {
      case 'close': dialog.close(); break;
      case 'account': account(); break;
      case 'copy-code': await copyOwnCode(); break;
      case 'check-claim': await refreshClaim(); break;
      case 'enter-team':
        keepDraft();
        await loadAccount();
        if (!state.teamReader) {
          account();
          tell('当前账号还不能进入这支球队的队内区，请核对认证状态。',true);
          await refresh();
          break;
        }
        scope = 'team';
        goBoard();
        await refresh();
        break;
      case 'reload': location.reload(); break;
      case 'board': goBoard(); break;
      case 'photo': {
        const url = button.querySelector('img')?.src || await getFreshCloudImageUrl(data.file);
        if (!url) throw problem('UNAVAILABLE');
        if (dialog.open) window.open(url,'_blank','noopener,noreferrer');
        else show('公开图片',`<img class="club-photo-full" src="${escape(url)}" alt="公开图片" referrerpolicy="no-referrer" decoding="async">`);
        break;
      }
      case 'rename': nameForm(); break;
      case 'clear-avatar': setAvatar(byId('club-nickname'),''); break;
      case 'sign-in': loginForm(); break;
      case 'guest':
        if (!state?.visitor) await loadAccount();
        if (!state?.visitor) throw problem('GUEST_EXPIRED');
        nameForm(); break;
      case 'leave': confirmAction('退出访客身份','退出后，原发言仍公开保留，但你可能无法再编辑或删除。确定退出？',data); break;
      case 'logout': {
        const result = await auth.signOut();
        if (result?.error) throw problem('UNAVAILABLE');
        forget();
        accountSignal?.postMessage('changed');
        const url = new URL(location.href);
        if (url.searchParams.get('club')==='login') url.searchParams.set('club','1');
        history.replaceState(history.state,'',url.href);
        location.reload();
        break;
      }
      case 'claim': claimForm(); break;
      case 'cancel-claim':
        await request('cancelClaim',{team:state.pending.team});
        await loadAccount(); account(); tell('申请已撤回。'); break;
      case 'profile': {
        const {profile} = await request('profile',{code:data.code});
        const revoke = state?.captain && state.me.code !== data.code && profile.badge?.team===team;
        show('当前公开资料',`<div class="club-stack"><div class="club-pass">${author(profile,false)}</div>
          <p>短号固定。头像可自行更换，旧发言显示当时的昵称和身份。微信登录标识只说明登录方式。</p>
          ${revoke?action('revoke','撤销队员认证',`data-code="${escape(data.code)}"`):''}</div>`);
        break;
      }
      case 'revoke': confirmAction('撤销认证','将停止该账号访问本队队内区，并释放认领名额。',data); break;
      case 'pending': await reviewQueue(); break;
      case 'decision': confirmAction(data.choice==='approve'?'确认本人':'拒绝申请',
        data.choice==='approve'?'确认已核对本人和固定短号 '+data.code+'，同意其进入本队队内区？':'确认拒绝这份申请？',data); break;
      case 'moderate':
      case 'remove': confirmAction(button.textContent,'确认处理这条内容？主帖下的回复也会一起隐藏。',data); break;
      case 'remove-old': confirmAction(button.textContent,data.reply?'删除这条历史回复？操作无法撤销。':'历史评价和下面的回复会一起删除，操作无法撤销。',data); break;
      case 'report': confirmAction('提交举报','队长将看到这条发言和你的球队短号。',data); break;
      case 'dismiss': await confirmed(data); break;
      case 'yes': await confirmed(button.clubAction); break;
      case 'more': await refresh(true,false); break;
      case 'read-public': await refresh(false,false); break;
      case 'reply':
      case 'edit': respond(data); break;
      case 'public':
      case 'team':
        if (scope !== data.do) { keepDraft(); scope = data.do; await refresh(); }
        break;
      case 'retry':
      case 'refresh':
        if (!auth) { location.reload(); break; }
        keepDraft();
        await loadAccount();
        if (dialog.open) account();
        await refresh(); break;
    }
  }

  async function perform(task, modal) {
    if (sending) return;
    sending = true;
    const form = modal ? dialog : board;
    form.setAttribute('aria-busy','true');
    const old = [...form.querySelectorAll('button:enabled,input:enabled,textarea:enabled,select:enabled')];
    old.forEach(el=>{el.disabled=true;});
    tell('请稍等…',false,modal);
    try {
      await task();
      if (byId(modal?'club-dialog-status':'club-board-status').textContent === '请稍等…') tell('',false,modal);
    } catch (e) {
      if (['SESSION','LOGIN_REQUIRED'].includes(e.clubCode)) {
        forget();
        show('请重新登录',`<div class="club-stack"><p>${errorMessage(e)}</p>${action('reload','重新连接')}</div>`);
      } else tell(errorMessage(e),true,modal);
    } finally {
      old.forEach(el=>{el.disabled=false;});
      form.removeAttribute('aria-busy');
      sending = false;
      if (accountChanged) recheck();
    }
  }
  function fallback() {
    toolbar.hidden = true;
    composer.innerHTML = official
      ? `<div class="club-welcome"><p>账号暂时未连接，仍可查看公开区。</p><div class="club-actions">${action('read-public','刷新留言')}${action('retry','重新连接')}</div></div>`
      : `<div class="club-welcome"><p>到腾讯云正式站查看最新留言、登录和评价球员。</p>${link('1','前往球队看台')}</div>`;
    if (official && !state) refresh(false,false);
  }
  async function recheck() {
    if (sending) { accountChanged = true; return; }
    accountChanged = false;
    if (!auth) return;
    try {
      const {member,guest} = identities(await currentSession());
      if (member !== sessionId || guest !== visitorId) {
        forget();
        await loadAccount();
        await refresh();
      } else if (state?.pending && (dialog.open ? inside.querySelector('[data-do="check-claim"]') : scope==='team')) {
        await perform(refreshClaim,dialog.open);
      } else if (scope==='team' && state?.teamReader) {
        keepDraft();
        await loadAccount();
        await refresh();
      } else if (trial?.isOpen()) {
        await loadAccount();
      }
    } catch {
      forget();
      fallback();
    }
  }
  // The first render of the roster, attendance and old reviews may add a
  // screenful above the board, after the shell has already followed the link.
  // Keep the shared destination first and realign once, only for a reader
  // who hasn't started interacting with the page in the meantime.
  function prepareBoardLink() {
    const {hash,searchParams} = new URL(location.href);
    const direct = !hash && !searchParams.has('cup') && searchParams.get('edit') !== '1'
      && ['1','login'].includes(searchParams.get('club'));
    if (!direct && hash !== '#club-board') return;
    board.parentElement.prepend(board);
    document.querySelector('.club-jump').textContent = '去球队看台留言 ↑';
    const events = ['wheel','touchstart','pointerdown','keydown','hashchange','pagehide'];
    let moved = false;
    const stop = () => {
      moved = true;
      for (const type of events) window.removeEventListener(type,stop,true);
    };
    for (const type of events) window.addEventListener(type,stop,{capture:true,passive:true});
    return () => requestAnimationFrame(() => {
      if (moved) return;
      stop();
      if (location.hash !== hash || dialog.open || document.hidden) return;
      const top = board.getBoundingClientRect().top;
      if (top < 62 || top > 110) board.scrollIntoView({block:'start',behavior:'instant'});
    });
  }
  let alignBoard;
  function setup() {
    team = ACTIVE_PROFILE.id;
    alignBoard = prepareBoardLink();
    trial = window.LaoheTrial?.install({
      active:team, official, origin, formations:FORMATIONS, time, escape,
      access:()=>({
        signedIn:!!sessionId && state?.signedIn===true && !state.visitor,
        code:state?.me?.code, badge:state?.me?.badge?.team,
        canTrial:state?.canTrial, teamReader:state?.teamReader, pending:!!state?.pending, paused:state?.paused
      }),
      read:id=>publicRead('getTrial',id),
      request:(op,payload)=>{
        if (!sessionId || !state?.canTrial || state.me?.badge?.team!==team ||
            !['trialForEdit','saveTrial'].includes(op)) throw problem('MEMBERS_ONLY');
        return request(op,op==='saveTrial'?{trialData:payload.trialData}:{});
      },
      denied:()=>{
        if (state) state.canTrial = false;
        markButtons();
        recheck();
      },
      claim:()=>{
        if (state?.signedIn && state.me && !state.me.badge && !state.pending) claimForm();
        else if (state?.visitor) loginForm();
        else account();
      },
      board:target=>{
        goBoard();
        if (scope!==target) perform(async()=>{
          keepDraft();
          if (target==='team') await loadAccount();
          scope = target;
          await refresh();
        },false);
      }
    });
    if (official) composer.innerHTML = '<p role="status">正在连接球队看台…</p>';
    historyReady = true;
    byId('club-season').textContent = teamName(team);
    byId('club-account-btn').addEventListener('click',account);
    byId('review-tool').hidden = location.protocol !== 'file:';
    document.querySelector('.club-jump').addEventListener('click',()=>{
      setMobileWorkspaceView('community');
    });
    dialog.addEventListener('cancel',e=>{if(sending)e.preventDefault();});
    dialog.addEventListener('close',()=>{
      if (!dialog.open) inside.replaceChildren();
      const url = new URL(location.href);
      if (url.searchParams.get('club') === 'login') {
        url.searchParams.set('club','1');
        history.replaceState(history.state,'',url.href);
      }
      const prev = dialogOpener;
      dialogOpener = null;
      if (prev && prev.isConnected && typeof prev.focus === 'function') prev.focus({preventScroll:true});
    });
    for (const root of [board,dialog]) {
      root.addEventListener('click',e=>{
        const button = e.target.closest('button[data-do]');
        if (button?.dataset.do==='avatar') { byId('club-avatar-file').click(); return; }
        if (button) perform(()=>click(button),root===dialog);
      });
      root.addEventListener('submit',e=>{
        e.preventDefault();
        perform(()=>submit(e.target),root===dialog);
      });
      root.addEventListener('change',e=>{
        if (e.target.id==='club-avatar-file') { perform(()=>chooseAvatar(e.target),true); return; }
        if (e.target.type === 'file') delete e.target.form.photoIds;
        if (e.target.id === 'club-kind') {
          byId('club-rating-box').hidden = !e.target.value;
          e.target.form.querySelector('[type=submit]').textContent = e.target.value?'提交评价':'发布留言';
        }
        if (e.target.id === 'club-team') perform(async()=>{
          const player = byId('club-person');
          player.innerHTML = '<option value="">请核对姓名和号码</option>';
          const roster = await request('hello',{team:e.target.value});
          player.insertAdjacentHTML('beforeend',options(roster.members));
        },true);
      });
    }
    if (!official) fallback();
    markButtons();
  }

  async function connect() {
    alignBoard?.();
    alignBoard = undefined;
    if (!official) { ready = true; return; }
    const params = new URLSearchParams(location.search);
    const login = params.get('club') === 'login' && !params.has('cup') && !params.has('edit') && !location.hash;
    try {
      const app = cloudSyncState.app;
      if (!app || !cloudSyncState.initialized) throw problem('UNAVAILABLE');
      auth = typeof app.auth === 'function' ? app.auth({persistence:'local'}) : app.auth;
      if (typeof auth?.getSession !== 'function' || typeof auth?.signInWithPassword !== 'function') {
        auth = null;
        throw problem('UNAVAILABLE');
      }
      if ('BroadcastChannel' in window) {
        accountSignal = new BroadcastChannel('laohe-club-session');
        accountSignal.onmessage = () => recheck();
      }
      window.addEventListener('pageshow', e=>{ if (e.persisted) recheck(); });
      document.addEventListener('visibilitychange',()=>{ if (!document.hidden) recheck(); });
      await loadAccount();
      ready = true;
      if (dialog.open || login) account();
      await refresh();
    } catch {
      ready = true;
      fallback();
      if (dialog.open || login) account();
    }
  }
  return { setup, connect, historyChanged };
})();
