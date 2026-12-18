/* Workspace presentation. Lineup state is owned by lineup.js. */
function setMobileWorkspaceView(view) {
  document.body.dataset.mobileView = view;
  document.querySelectorAll('.mobile-view-switch a[data-mobile-view]').forEach(link => {
    if (link.dataset.mobileView === view) link.setAttribute('aria-current', 'location');
    else link.removeAttribute('aria-current');
  });
  requestAnimationFrame(updatePosterPreviewScale);
}

function syncWorkspaceNavigation() {
  const url = new URL(location.href);
  // Pasting a personal link into an existing tab can be a fragment-only
  // navigation. Give it the same clean initialization as a newly opened link.
  if (url.hash.startsWith('#photo-invite=')) { location.reload(); return; }
  document.querySelectorAll('.workspace-nav a[data-workspace]').forEach(link => {
    const destination = new URL(url.href);
    destination.searchParams.delete('cup');
    destination.searchParams.delete('card');
    destination.searchParams.delete('photo');
    if (destination.searchParams.get('club') === 'login') destination.searchParams.set('club','1');
    destination.searchParams.set('team', link.dataset.workspace);
    link.href = destination.href;
  });
  // A query survives the test domain's first-visit confirmation even if it
  // strips the fragment. This only navigates to the controls, never unlocks.
  const directEdit = !url.hash && url.searchParams.get('edit') === '1' && !url.searchParams.has('cup');
  const directClub = !url.hash && !directEdit && !url.searchParams.has('cup') && ['1','login'].includes(url.searchParams.get('club'));
  if (!url.hash && !directEdit && !directClub) {
    setMobileWorkspaceView('lineup');
    return;
  }
  const target = document.getElementById(directEdit ? 'lineup-controls' : directClub ? 'club-board' : url.hash.slice(1));
  if (!target) return;
  const view = target.closest('#draw-panel') ? 'community'
    : target.closest('#lineup-controls') ? 'controls'
    : target.closest('#poster-stage') ? 'lineup' : '';
  if (!view) return;
  setMobileWorkspaceView(view);
  // Back/forward and shared links can point into a previously hidden mobile pane.
  if (directEdit || directClub || window.matchMedia('(max-width: 820px)').matches) {
    requestAnimationFrame(() => {
      if (location.hash === url.hash) target.scrollIntoView({ block: 'start' });
    });
  }
}

function setupWorkspaceShell() {
  document.title = PLAYER_COUNT === 8 ? `${ACTIVE_PROFILE.name} · 2026 浙大星辰杯` : '老和山之翼 · 11 人制阵容';
  setupCup();
  document.body.dataset.workspace = ACTIVE_PROFILE.id;
  setMobileWorkspaceView('lineup');
  const viewIcons = { lineup: 'users-round', controls: 'sliders-horizontal', community: 'trophy' };
  document.querySelectorAll('.mobile-view-switch a[data-mobile-view]').forEach(link => {
    const view = link.dataset.mobileView;
    link.insertAdjacentHTML('afterbegin', uiIcon(viewIcons[view]));
    link.addEventListener('click', event => {
      if (!event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) setMobileWorkspaceView(view);
    });
  });
  document.getElementById('mobile-export-btn').innerHTML = uiIcon('download') + '导出';
  document.getElementById('mobile-export-btn').addEventListener('click', exportPoster);
  document.querySelectorAll('.workspace-nav a[data-workspace]').forEach(link => {
    if (link.dataset.workspace === ACTIVE_PROFILE.id) link.setAttribute('aria-current', 'page');
    link.addEventListener('click', event => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      if (link.dataset.workspace === ACTIVE_PROFILE.id) {
        event.preventDefault();
        return;
      }
      saveLastState();
    });
  });
  syncWorkspaceNavigation();
  window.addEventListener('hashchange', syncWorkspaceNavigation);
  const formationRow = document.querySelector('.formation-btn').parentElement;
  formationRow.querySelectorAll('button').forEach(button => button.remove());
  Object.entries(FORMATIONS).filter(([,value]) => value.slots.length === PLAYER_COUNT).forEach(([key,value]) => {
    const button = document.createElement('button');
    button.type = 'button'; button.className = 'ctrl-btn formation-btn';
    button.dataset.formation = key; button.textContent = value.label;
    formationRow.appendChild(button);
  });
  const panel = document.querySelector('.control-panel');
  const restore = document.createElement('button');
  restore.type = 'button'; restore.id = 'restore-default-lineup'; restore.className = 'ctrl-btn';
  restore.innerHTML = uiIcon('rotate-ccw') + '恢复默认阵容';
  restore.title = '恢复本场默认首发与阵型，保留照片和互动；当前排阵自动存为备份';
  restore.addEventListener('click', restoreDefaultLineup);
  formationRow.appendChild(restore);
  const advanced = document.createElement('details');
  advanced.className = 'advanced-controls';
  advanced.innerHTML = '<summary>球队管理与保存</summary><div class="advanced-inner"></div>';
  panel.appendChild(advanced);
  const coreRows = [formationRow, document.querySelector('.kit-btn').parentElement, document.getElementById('starter-slot-select').closest('.control-row'), document.getElementById('export-png-btn').closest('.control-row')];
  const editRow = document.querySelector('.edit-row');
  // Keep editing and primary actions discoverable; move less frequent settings into one disclosure.
  panel.querySelectorAll(':scope > .control-row, :scope > .control-section').forEach(row => {
    if (!coreRows.includes(row) && row !== editRow && !row.classList.contains('sync-row')) advanced.lastElementChild.appendChild(row);
  });
  const roster = document.createElement('details');
  roster.className = 'control-section roster-section';
  roster.innerHTML = '<summary>完整名单与照片</summary><input type="search" class="ctrl-input roster-search" id="roster-search" aria-label="按姓名或号码搜索名单" placeholder="搜索姓名或号码"><div id="workspace-roster" class="roster-list"></div><button type="button" class="ctrl-btn" id="manage-roster-photos">管理球员照片</button><p class="help">队员可向领队索取个人换照链接，自行上传主场照和客场照。</p>';
  panel.insertBefore(roster, advanced);
  setupMemberPhotoUI(roster);
  document.getElementById('roster-search').addEventListener('input', renderWorkspaceSummary);
  const help = panel.querySelector(':scope > .help');
  if (help && help.id !== 'draft-notice') advanced.lastElementChild.appendChild(help);
  panel.querySelectorAll(':scope > .help:not(#draft-notice)').forEach(item => advanced.lastElementChild.appendChild(item));
  document.getElementById('manage-roster-photos').addEventListener('click', () => {
    setMobileWorkspaceView('controls');
    advanced.open = true;
    const manager = document.getElementById('photo-manager').closest('details');
    manager.open = true;
    (canEdit() ? manager : editRow).scrollIntoView({behavior:'smooth',block:'center'});
  });
  const reload = document.createElement('button');
  reload.type = 'button'; reload.className = 'ctrl-btn'; reload.textContent = '重新载入云端';
  reload.hidden = !isCloudBaseSyncHost();
  reload.addEventListener('click', async () => {
    if (!cloudSyncState.initialized) return;
    if (cloudSyncState.localDirty && !confirm('重新载入会替换当前草稿。建议先导出 JSON 备份，再继续。')) return;
    const snapshot = await readCloudSnapshot({ discardDraft: true }).catch(error => { updateSyncStatus('error',error.message); return null; });
    if (snapshot && applySnapshot(snapshot, false)) {
      cloudSyncState.localDirty = false;
      localStorage.removeItem(`laohe-${ACTIVE_PROFILE.id}-draft`);
      updateSyncStatus('synced','已载入云端最新阵容');
    }
  });
  document.querySelector('.sync-row').appendChild(reload);
  if (ACTIVE_PROFILE.id !== 'legacy-11') {
    const texts = {teamCn:ACTIVE_PROFILE.name,teamEn:'ZJU SAA · 星辰杯',titleCn:'首发阵容',titleEn:'8-A-SIDE',style:'8 人制',meta:`2026 浙大星辰杯 · ${ACTIVE_PROFILE.name}`,footer:ACTIVE_PROFILE.name + ' · 2026 星辰杯'};
    for (const [key,value] of Object.entries(texts)) document.querySelector(`[data-edit-key="${key}"]`).textContent = value;
    document.querySelector('.legends').hidden = true;
  }
  document.querySelector('.control-panel h2').innerHTML = uiIcon('sliders-horizontal') + '排阵工作台';
  document.getElementById('team-play-context').textContent = `${ACTIVE_PROFILE.name} · ${PLAYER_COUNT} 人制`;
  if (location.hostname === 'zy-zhichaoyu.github.io' && !isCloudBaseSyncHost()) {
    const notice = document.createElement('p');
    notice.className = 'cup-local-notice';
    notice.textContent = '这里的报名和投票只保存在当前浏览器。发言请到球队正式站。';
    const live = document.createElement('a');
    live.href = `https://${CLOUDBASE_CONFIG.cloudHosts[0]}/?team=${ACTIVE_PROFILE.id}#team-play-tool`;
    live.textContent = '去球队正式站参与互动';
    notice.append(live);
    document.querySelector('.team-play-heading').after(notice);
  }
  document.querySelector('#review-tool > h2').textContent = '球员评价';
  document.querySelector('#draw-card .draw-meta').textContent = `${ACTIVE_PROFILE.name} · 球员与球队成员`;
  document.querySelector('#draw-card .draw-intro').textContent = '抽一张卡，看看这次是谁。';
  document.getElementById('draw-card').classList.add('is-empty');
  document.querySelector('#draw-card .draw-avatar').innerHTML = uiIcon('users-round');
  document.getElementById('export-png-btn').innerHTML = uiIcon('download') + '导出 PNG 海报';
  renderWorkspaceSummary();
}

function renderWorkspaceSummary() {
  const roster = [...SQUAD_DATA.starters, ...SQUAD_DATA.bench];
  const home = roster.filter(p => p.avatarHome || p.avatar).length;
  const away = roster.filter(p => p.avatarAway).length;
  refreshPhotoInvitePlayers(roster);
  document.getElementById('workspace-team-title').textContent = `${ACTIVE_PROFILE.name} · ${PLAYER_COUNT} 人制`;
  const captains = roster.filter(p=>p.captain).map(p=>p.name).join('、') || '待指定';
  document.getElementById('workspace-team-meta').textContent = `队长 ${captains} · ${MANAGER_DATA.role} ${MANAGER_DATA.name}`;
  document.getElementById('workspace-roster-note').textContent = `蓝卡 ${away}/${roster.length} · 红卡 ${home}/${roster.length}`;
  renderCupDeck();
  const list = document.getElementById('workspace-roster');
  if (!list) return;
  list.replaceChildren();
  const query = (document.getElementById('roster-search')?.value || '').trim().toLowerCase();
  roster.filter(player => `${player.name} ${player.num}`.toLowerCase().includes(query)).sort((a,b)=>Number(a.num)-Number(b.num)).forEach(player => {
    const row = document.createElement('div'); row.className = 'roster-person';
    row.dataset.injured = String(player.status === 'injured');
    const number = document.createElement('strong'); number.textContent = `#${player.num}`;
    const name = document.createElement('span'); name.textContent = player.name + (player.captain ? ' C' : '');
    const status = document.createElement('small'); status.className = player.status === 'injured' ? 'status-pill' : '';
    const kits = [player.avatarAway && '蓝', (player.avatar || player.avatarHome) && '红'].filter(Boolean);
    const health = { injured: '受伤', suspended: '停赛', red: '红牌', yellow: '黄牌' }[player.status];
    status.textContent = [health, kits.length ? kits.join(' / ') + '卡' : '待补照片'].filter(Boolean).join(' · ');
    row.append(number,name,status); list.append(row);
  });
  if (!list.children.length) { const empty = document.createElement('p'); empty.className = 'help'; empty.textContent = '没有匹配的队员，请换一个姓名或号码。'; list.appendChild(empty); }
}

// The archive is bundled separately from every editable squad and vote list.
function archivePortraits(person) {
  const photos = person.photos || (person.avatar
    ? [{ src: person.avatar, label: '校园旧照' }]
    : [{ src: person.avatarHome, label: '主场旧卡' }, { src: person.avatarAway, label: '客场旧卡' }]);
  return photos.filter(p => /^assets\/(?:alumni|legends|players|cup26)\/[^/\\?#]+\.(?:png|jpe?g|webp)$/i.test(p.src || ''));
}

function archiveStatus(person) {
  return person.status === 'exchange' ? '交流中' : '毕业队员';
}

function archiveSuccessor(person) {
  const next = person.successor;
  if (!next || !LaoheCompetition.profiles[next.team]) return null;
  const squad = ACTIVE_PROFILE.id === next.team
    ? SQUAD_DATA
    : LaoheCompetition.buildPlayerData(next.team, window.LAOHE_PLAYER_DATA);
  return [...squad.starters, ...squad.bench].find(p =>
    p.id === next.id && Number(p.num) === Number(person.num)) || null;
}

function renderAlumniArchive() {
  const section = document.getElementById('alumni-archive');
  const grid = document.getElementById('alumni-grid');
  if (!section || !grid) return;
  section.hidden = ALUMNI_DATA.length === 0;
  const graduated = ALUMNI_DATA.filter(p => p.status === 'graduated').length;
  const away = ALUMNI_DATA.filter(p => p.status === 'exchange').length;
  document.getElementById('alumni-summary').textContent = [graduated && graduated + ' 位毕业队员',
    away && away + ' 位交流队员'].filter(Boolean).join(' · ');
  const node = (tag, className, text) => {
    const el = document.createElement(tag);
    el.className = className;
    if (text) el.textContent = text;
    return el;
  };
  const order = p => p.successor ? 0 : p.status === 'exchange' ? 1 : 2;
  const fragment = document.createDocumentFragment();
  for (const person of [...ALUMNI_DATA].sort((a,b) => order(a) - order(b))) {
    const successor = archiveSuccessor(person);
    const article = node('article', 'alumni-person');
    article.dataset.person = person.id;
    article.dataset.layout = successor ? 'relay' : person.status === 'exchange' ? 'exchange' : 'portrait';
    const pictures = node('div', 'alumni-photos');
    const page = (src, label, index, current = false) => {
      const action = node('button', 'alumni-photo');
      action.type = 'button';
      action.dataset.memory = person.id;
      action.dataset.photo = String(index);
      if (current) action.dataset.successor = 'true';
      action.setAttribute('aria-label', current ? '查看' + successor.name + '的本届球员卡' : '查看' + person.name + '的' + label);
      if (src) action.innerHTML = renderImageTag('alumni-photo-img', src, '', '');
      else action.append(node('span','alumni-missing', '待补照片'));
      action.append(node('span', 'alumni-photo-label', label));
      pictures.append(action);
    };
    const photos = archivePortraits(person);
    if (successor) {
      page(photos[0].src, '老 ' + person.num + ' 号 · ' + person.name, 0);
      page(resolveImageSource(successor.avatarAway), '本届 · ' + successor.name, 0, true);
    } else {
      photos.forEach(({ src, label }, i) => page(src, label, i));
    }
    const copy = node('div', 'alumni-copy');
    const badge = successor ? '球衣传承' : archiveStatus(person);
    const title = successor ? person.num + ' 号接力' : person.name;
    copy.append(node('span', 'alumni-kicker', badge), node('h3', 'alumni-name', title));
    if (!successor) copy.prepend(node('b', 'alumni-number', String(person.num).padStart(2, '0')));
    const note = successor ? '从十一人制到星辰杯，点开两张卡，看看同一个号码的两位队友。' : person.caption;
    if (successor || person.status === 'exchange') copy.append(node('p', 'alumni-caption', note));
    article.append(copy, pictures);
    fragment.append(article);
  }
  grid.replaceChildren(fragment);
}

function restoreDefaultLineup() {
  if (!canEdit()) return;
  const presets = getPresets();
  presets['恢复默认前的备份'] = createSnapshot();
  if (!setPresets(presets, true)) return;
  SQUAD_DATA = LaoheDefaults.arrange(SQUAD_DATA, INLINE_PLAYER_DATA);
  currentFormation = DEFAULT_FORMATION;
  normalizeSquadData();
  applyCurrentFormationLabels();
  updateControls();
  renderAll();
  saveLastState();
  renderPresetSelect('');
  updateSyncStatus('ready', '已恢复默认阵容，原排阵已存入预设');
}
