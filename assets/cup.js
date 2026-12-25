/* The match centre reads the active roster. Opening a card or playing a round
   does not edit, publish, vote, or select a player on the match forms. */
function cupShuffle(values, random = Math.random) {
  const result = values.slice();
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

function cupQuestions(players, random = Math.random) {
  const pool = [...new Map(players.filter(p => p.src && p.name && !p.jerseyCard).map(p => [p.name, p])).values()];
  if (pool.length < 4) return [];
  return cupShuffle(pool, random).slice(0, 5).map(answer => {
    const others = cupShuffle(pool.filter(p => p !== answer), random).slice(0, 3);
    return { answer, options: cupShuffle([...others, answer], random) };
  });
}

function cupPublicLink(href, team, view, card) {
  // Never forward a photo invitation, private fragment or other query string.
  const url = new URL(href);
  url.username = '';
  url.password = '';
  url.hash = '';
  url.search = '';
  url.searchParams.set('team', team);
  url.searchParams.set('cup', view);
  if (card != null) url.searchParams.set('card', String(card));
  return url.href;
}

function cupMembers() {
  const jerseys = cupJerseySources(window.LAOHE_PLAYER_DATA);
  return [...SQUAD_DATA.starters, ...SQUAD_DATA.bench].map((player, index) => ({
    ...player, starter: index < PLAYER_COUNT, src: resolveImageSource(player.avatarAway),
    jerseyCard: jerseys.has(player.avatarAway)
  })).sort((a, b) => Number(a.num) - Number(b.num));
}

const cupJerseyCache = new WeakMap();
function cupJerseySources(master) {
  // A custom photo replacing a shirt card is still a photo. Some historical
  // snapshots lack the flag, so compare against the marked source files.
  if (master && typeof master === 'object' && cupJerseyCache.has(master)) return cupJerseyCache.get(master);
  const set = new Set([...master.starters, ...master.bench, ...master.legends]
    .filter(p => p.jerseyCard).flatMap(p => [p.avatarHome, p.avatarAway]).filter(Boolean));
  if (master && typeof master === 'object') cupJerseyCache.set(master, set);
  return set;
}

function cupCatalogue(competition, master, activeTeam, active, includeActiveStaff = false) {
  const cards = [];
  const jerseys = cupJerseySources(master);
  function add(person, team, kind, starter = false) {
    if (!person?.name) return;
    const scope = kind === 'memory' ? 'memory' : team === 'legacy-11' ? 'legacy' : 'current';
    const num = String(person.num ?? '');
    const home = person.avatarHome || (scope === 'memory' ? '' : person.avatar) || '';
    const away = person.avatarAway || '';
    cards.push({
      // The same person can wear two numbers or have separate staff and player cards.
      key: [kind, num, competition.playerId(person.name).replace(/^player-/, '')].join('-'),
      id: person.id, kind, scope, team, name: person.name, num, starter,
      caption: { player: starter ? '首发' : '替补', legend: '绝版人物', coach: '教练', manager: person.role || '领队',
        memory: person.status === 'exchange' ? '交流中' : '毕业队员' }[kind],
      captain: person.captain, role: person.role || person.pos, status: person.status,
      home, away, useDefaultPhotos: person.useDefaultPhotos !== false,
      jersey: { home: jerseys.has(home), away: jerseys.has(away) }
    });
  }
  const current = activeTeam === 'zhiyin-8' ? ['zhiyin-8', 'wings-8'] : ['wings-8', 'zhiyin-8'];
  for (const team of [...current, 'legacy-11']) {
    // Never load another team's draft into this workspace.
    const squad = team === activeTeam ? active : competition.buildPlayerData(team, master);
    const people = [...squad.starters, ...squad.bench].sort((a, b) => Number(a.num) - Number(b.num));
    for (const person of people) add(person, team, 'player', squad.starters.includes(person));
    if (team === 'legacy-11') {
      for (const legend of squad.legends) add(legend, team, 'legend');
      add(squad.coach, team, 'coach');
      add(squad.manager, team, 'manager');
    } else if (includeActiveStaff && team === activeTeam) {
      // Staff portraits are reachable from the team strip or a direct link.
      // Do not count them again as players in the tournament album.
      if (squad.coach?.show) add(squad.coach, team, 'coach');
      if (squad.manager?.show) add(squad.manager, team, 'manager');
    }
  }
  for (const person of master.alumni) add(person, 'legacy-11', 'memory');
  return cards;
}

function cupLinkedCard(cards, team, key) {
  if (!key) return null;
  // Original links used only a shirt number. Never match a different team's
  // card or fall back to a different person when the identity doesn't match.
  const matches = cards.filter(p => p.team === team && (p.key === key ||
    (/^\d+$/.test(key) && p.kind === 'player' && p.num === key)));
  return matches.length === 1 ? matches[0] : null;
}

function cupPitchCard(cards, team, kind, person) {
  if (!person) return null;
  // Legacy players can have no id, or the same id on two different shirts.
  const matches = cards.filter(p => p.team === team && p.kind === kind &&
    p.name === person.name && p.num === String(person.num ?? ''));
  return matches.length === 1 ? matches[0] : null;
}

// A direct link (especially file://) can render before the game script loads.
// The draw button is reused, so cancel a pending bind when the card changes.
function bindCardDuel(btn, team, kind, person, kit) {
  if (btn.onDuelReady) document.removeEventListener('DOMContentLoaded', btn.onDuelReady);
  btn.hidden = true;
  btn.onclick = null;
  const bind = () => {
    delete btn.onDuelReady;
    const action = window.LaoheCardDuel?.(team, kind, person, kit);
    if (!action) return;
    btn.textContent = action.label;
    btn.onclick = action.open;
    btn.setAttribute('aria-haspopup', 'dialog');
    btn.hidden = false;
  };
  if (!window.LaoheCardDuel && document.readyState === 'loading') {
    btn.onDuelReady = bind;
    document.addEventListener('DOMContentLoaded', bind, { once: true });
  } else bind();
}

function cupSearch(cards, query) {
  const clean = text => String(text).normalize('NFKC').replace(/\s+/g, '').toLowerCase();
  const term = clean(query);
  if (!term) return cards;
  if (/^#\d+号?$|^\d+号$/.test(term)) return cards.filter(p => p.num === term.replace(/^#|号$/g, ''));
  return cards.filter(p => clean(p.name + p.num).includes(term) || clean(p.num + p.name).includes(term));
}

function appendCupInfo(grid) {
  const panel = document.createElement('div');
  panel.className = 'cup-team-info';
  const copy = document.createElement('div');
  copy.innerHTML = `<strong>${ACTIVE_PROFILE.name}</strong>
    <p>首发 ${SQUAD_DATA.starters.length} 人 · 替补 ${SQUAD_DATA.bench.length} 人</p>`;
  panel.append(copy);
  // Use a clean public address only. Never encode a local URL, an invite or a draft.
  if (typeof QRCode === 'function' && location.protocol === 'https:' &&
      (isCloudBaseSyncHost() || location.hostname === 'zy-zhichaoyu.github.io')) {
    const qr = document.createElement('div');
    qr.className = 'cup-qr';
    const base = new URL('./', location.href);
    const url = cupPublicLink(base, ACTIVE_PROFILE.id, 'album');
    new QRCode(qr, { text: url, width: 328, height: 328, correctLevel: QRCode.CorrectLevel.M });
    const prompt = document.createElement('p');
    prompt.textContent = '扫码看球员图鉴';
    copy.append(prompt);
    panel.append(qr);
  }
  grid.append(panel);
}

function renderCupDeck() {
  const deck = document.getElementById('cup-deck');
  if (PLAYER_COUNT !== 8) return;
  const players = cupMembers().filter(p => p.src);
  const preferred = ACTIVE_PROFILE.id === 'wings-8' ? [77, 20, 11] : [17, 15, 29];
  const picks = new Set([...preferred.map(num => players.find(p => Number(p.num) === num)), ...players]);
  const portraits = [...picks].filter(Boolean).slice(0, 3);
  const key = portraits.map(p => p.src);
  if (deck.sources && key.length === deck.sources.length && key.every((src, i) => src === deck.sources[i])) return;
  deck.sources = key;
  deck.innerHTML = portraits.map(p => renderImageTag('cup-face', p.src)).join('');
  deck.hidden = portraits.length < 3;
}

function setupCup() {
  const dialog = document.getElementById('cup-dialog');
  const title = document.getElementById('cup-heading');
  const body = document.getElementById('cup-body');
  const posters = window.LAOHE_PLAYER_DATA.cupFinal.posters;
  const bestKey = `laohe-cup-2026-quiz-${ACTIVE_PROFILE.id}`;
  const base = location.protocol === 'file:' ? 'https://zy-zhichaoyu.github.io/laohe-wings-lineup/' : location.href;
  const link = (view, card, team = ACTIVE_PROFILE.id) => cupPublicLink(base, team, view, card);
  let step = null;
  let query = '';
  let scroll = 0;
  let scope = PLAYER_COUNT === 11 ? 'legacy' : 'current';
  let color = 'away';
  const scopes = { current: '本届', legacy: '历史阵容', memory: '球队记忆' };
  const colors = { away: '客场蓝', home: '主场红' };
  const catalogue = (includeActiveStaff = false) => cupCatalogue(LaoheCompetition, window.LAOHE_PLAYER_DATA, ACTIVE_PROFILE.id, {
    ...SQUAD_DATA, legends: LEGENDS_DATA, coach: COACH_DATA, manager: MANAGER_DATA
  }, includeActiveStaff);
  // Only the active team's player cards may contain a live replacement.
  // Keep the upload reference intact and never fill a deliberately empty slot.
  const backupFor = (p, kit) => {
    if (p.kind !== 'player' || p.team !== ACTIVE_PROFILE.id || !p[kit]) return '';
    const backup = getDefaultPlayerAvatar(p, kit);
    return backup === p[kit] ? '' : backup;
  };
  let swipe, opener = null;

  function show(view, heading, markup) {
    step = null;
    if (!dialog.open) opener = document.activeElement;
    dialog.dataset.view = view;
    title.textContent = heading;
    body.innerHTML = markup;
    if (!dialog.open) dialog.showModal();
    title.focus({ preventScroll: true });
    body.scrollTop = 0;
  }
  function button(label, handler, style = '') {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = label;
    btn.className = style;
    btn.addEventListener('click', handler);
    return btn;
  }
  function addDuel(team, kind, player, kit) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'cup-primary cup-duel';
    bindCardDuel(btn, team, kind, player, kit);
    body.querySelector('.cup-links').before(btn);
  }
  function copyButton(label, value) {
    const btn = button(label, async () => {
      try {
        await navigator.clipboard.writeText(value);
        btn.textContent = '已复制';
        setTimeout(() => { btn.textContent = label; }, 1800);
      } catch {
        const input = document.createElement('input');
        input.className = 'cup-copy';
        input.setAttribute('aria-label', '长按或全选复制');
        input.readOnly = true;
        input.value = value;
        btn.parentNode.after(input);
        input.select();
        btn.disabled = true;
        btn.textContent = '请手动复制';
      }
    });
    return btn;
  }
  function download(src, name, image) {
    const a = document.createElement('a');
    a.download = name;
    a.textContent = '保存图片';
    a.className = 'cup-primary';
    const source = window.LaoheSourcePhotos;
    if (source?.matches(src)) {
      const prepare = async () => {
        a.textContent = '正在载入原图';
        a.setAttribute('aria-busy', 'true');
        a.removeAttribute('href');
        try {
          const photo = await source.load(src);
          if (!a.isConnected) return;
          image.src = photo.url;
          a.href = photo.url;
          a.textContent = '保存图片';
          a.onclick = null;
        } catch {
          if (!a.isConnected) return;
          a.textContent = '重试加载原图';
          a.href = '#';
          a.onclick = e => { e.preventDefault(); prepare(); };
        } finally {
          a.removeAttribute('aria-busy');
        }
      };
      prepare();
    } else {
      a.href = src;
      // Chromium can ignore download for a file opened from disk. Keep the
      // lineup tab intact when the original image opens in that case.
      if (location.protocol === 'file:') {
        a.target = '_blank';
        a.rel = 'noopener';
        a.textContent = '原图另存';
      }
    }
    return a;
  }
  function fullImage(src, alt, backup = '') {
    const img = new Image();
    img.alt = alt;
    img.className = 'cup-full';
    if (backup && src !== backup) img.dataset.fallbackSrc = backup;
    img.decoding = 'async';
    const source = window.LaoheSourcePhotos;
    if (source?.matches(src)) {
      const preview = getPortraitPreview(src);
      if (preview) img.src = preview;
    } else img.src = src;
    return img;
  }

  function saveCard(src, file, image) {
    if (/^assets\/.+\.(webp|jpe?g|png)$/i.test(src)) {
      return download(src, file + '.' + src.split('.').pop(), image);
    }
    // The download attribute alone is ignored for cross-origin cloud URLs.
    // Reuse the poster's image loader and save its bytes, never the signed URL.
    const save = button('保存图片', async () => {
      save.disabled = true;
      save.textContent = '正在准备图片';
      try {
        const original = image.dataset.fallbackApplied === 'true' && image.dataset.fallbackSrc;
        const data = await getExportSafeImageSource(original || image.currentSrc || image.src || src);
        const type = /^data:image\/(webp|png|jpe?g|gif);/i.exec(data)?.[1];
        if (!type) throw new Error('无法下载此图片');
        const a = document.createElement('a');
        a.href = data;
        a.download = file + '.' + type.replace('jpeg', 'jpg');
        a.click();
        save.textContent = '保存图片';
      } catch {
        save.textContent = '重试保存或长按图片';
      } finally {
        save.disabled = false;
      }
    }, 'cup-primary');
    return save;
  }

  function waitForCardImage(value, placeholder, ready, backup) {
    // resolveImageSource already started the refresh. Don't request a second
    // signed URL or redraw an unrelated card if the user has swiped away.
    const fileID = parseCloudImageReference(value)?.fileID;
    const pending = pendingCloudImageRefreshes.get(fileID);
    function unavailable() {
      if (backup) ready(backup);
      else placeholder.textContent = '图片暂不可用';
    }
    if (!pending) { unavailable(); return; }
    pending.then(() => {
      if (!placeholder.isConnected) return;
      const cached = cloudImageUrlCache.get(fileID);
      if (isCloudImageUrlFresh(cached)) ready(cached.url);
      else unavailable();
    });
  }

  function album(restore = false, returnKey = '') {
    if (!restore) {
      query = '';
      scroll = 0;
      scope = PLAYER_COUNT === 11 ? 'legacy' : 'current';
      color = 'away';
    }
    const cards = catalogue();
    show('album', '球员图鉴', `
      <div class="cup-browser">
        <div class="cup-scopes" role="group" aria-label="选择名单"></div>
        <div class="cup-search-row">
          <input class="cup-search" type="search" placeholder="搜姓名或号码" aria-label="搜索球员姓名或号码">
          <div class="cup-colors" role="group" aria-label="选择球衣"></div>
        </div>
        <div class="cup-filter"><span role="status"></span></div>
      </div>
      <div class="cup-grid"></div>`);
    const grid = body.querySelector('.cup-grid');
    const search = body.querySelector('.cup-search');
    const tabs = body.querySelector('.cup-scopes');
    const kits = body.querySelector('.cup-colors');
    for (const [key, label] of Object.entries(scopes)) {
      const tab = button(label, () => { scope = key; filter(); });
      tab.dataset.scope = key;
      tab.append(document.createElement('span'));
      tabs.append(tab);
    }
    for (const [key, label] of Object.entries(colors)) {
      const tab = button(label, () => { color = key; filter(); });
      tab.dataset.color = key;
      kits.append(tab);
    }
    body.querySelector('.cup-filter').append(button('经典猜队友', startQuiz, 'cup-classic'));
    function filter() {
      query = search.value;
      const matches = cupSearch(cards, query);
      const players = matches.filter(p => p.scope === scope);
      for (const tab of tabs.children) {
        const key = tab.dataset.scope;
        tab.setAttribute('aria-pressed', String(key === scope));
        tab.querySelector('span').textContent = matches.filter(p => p.scope === key).length;
      }
      for (const tab of kits.children) tab.setAttribute('aria-pressed', String(tab.dataset.color === color));
      body.querySelector('.cup-filter span').textContent = `${players.filter(p => p[color]).length} / ${players.length} 张${colors[color]}卡`;
      body.scrollTop = 0;
      grid.dataset.color = color;
      grid.replaceChildren();
      players.forEach((p, index) => {
        const item = button('', () => {
          scroll = body.scrollTop;
          detail(players, index, color);
        }, 'cup-tile');
        item.dataset.card = p.key;
        const info = p.scope === 'current' ? LaoheCompetition.profiles[p.team].name : p.caption;
        const src = resolveImageSource(p[color]);
        const backup = backupFor(p, color);
        const label = [info, p.jersey[color] ? '球衣卡' : p.captain ? '队长' : ''].filter(Boolean).join(' · ');
        item.innerHTML = (src ? renderImageTag('cup-thumb', src, backup) :
          `<span class="cup-empty">${p[color] ? '载入中' : colors[color] + '待补'}</span>`) +
          `<span><b>${escapeHtml(p.num)}</b>${escapeHtml(p.name)}</span><small>${escapeHtml(label)}</small>`;
        grid.appendChild(item);
        if (!src && p[color]) {
          const placeholder = item.querySelector('.cup-empty');
          waitForCardImage(p[color], placeholder, url => {
            placeholder.outerHTML = renderImageTag('cup-thumb', url, backup);
          }, backup);
        }
      });
      if (!players.length) {
        const empty = document.createElement('div');
        empty.className = 'cup-no-match';
        empty.textContent = matches.length ? '这份名单没有匹配项，试试其他分类。' : '没有找到这名球员。';
        empty.append(button('清空搜索', () => { search.value = ''; filter(); search.focus(); }));
        grid.append(empty);
      }
    }
    search.value = query;
    search.addEventListener('input', filter);
    filter();
    body.scrollTop = scroll;
    if (returnKey) [...grid.children].find(item => item.dataset.card === returnKey)?.focus({ preventScroll: true });
  }

  function openCard(player, kit = 'away') {
    if (!player) { album(); return; }
    query = '';
    scroll = 0;
    scope = player.scope;
    if (scope === 'current' && ['coach','manager'].includes(player.kind)) {
      detail([player], 0, kit);
      return;
    }
    const players = catalogue().filter(p => p.scope === scope);
    const index = players.findIndex(p => p.team === player.team && p.key === player.key);
    if (index < 0) { album(); return; }
    detail(players, index, kit);
  }

  function detail(players, index, kit) {
    const p = players[index];
    color = kit;
    const src = resolveImageSource(p[kit]);
    const backup = backupFor(p, kit);
    const status = { injured: '受伤', suspended: '停赛', red: '红牌', yellow: '黄牌' }[p.status];
    const position = p.kind === 'player' && p.starter ? p.role : '';
    const label = p.scope === 'current' ? LaoheCompetition.profiles[p.team].name : scopes[p.scope];
    const info = [p.captain && '队长', p.caption, position, status, p.jersey[kit] && '球衣背号卡'].filter(Boolean);
    show('card', `${label} · ${index + 1} / ${players.length}`, `
      <div class="cup-detail" data-color="${kit}">
        <div class="cup-picture"></div>
        <div class="cup-caption">
          <div class="cup-profile"><b>${escapeHtml(p.num)}</b><h3>${escapeHtml(p.name)}</h3></div>
          <p>${escapeHtml(info.join(' · '))}</p>
          <div class="cup-buttons"></div>
          <div class="cup-links"></div>
        </div>
      </div><div class="cup-steps"></div>`);
    const picture = body.querySelector('.cup-picture');
    const cardLabel = colors[kit] + (p.jersey[kit] ? '球衣背号卡' : '卡');
    const kits = body.querySelector('.cup-buttons');
    for (const [key, kitLabel] of Object.entries(colors)) {
      const btn = button(kitLabel + (p[key] ? '' : ' · 待补'), () => detail(players, index, key));
      btn.dataset.color = key;
      btn.setAttribute('aria-pressed', String(kit === key));
      btn.disabled = !p[key];
      kits.append(btn);
    }
    const actions = body.querySelector('.cup-links');
    addDuel(p.team, p.kind, p, kit);
    actions.append(copyButton('复制卡片链接', link(kit === 'away' ? 'blue' : 'red', p.key, p.team)));
    function display(url) {
      const image = fullImage(url, p.name + '的' + cardLabel, backup);
      if (backup) image.addEventListener('load', () => {
        if (image.isConnected && (url === backup || image.dataset.fallbackApplied === 'true')) {
          const note = picture.parentElement.querySelector('.cup-caption p');
          note.textContent = [...info, '上传图暂不可用，显示原卡'].join(' · ');
        }
      });
      picture.replaceChildren(image);
      const name = safeFileName(`${label}-${p.num}-${p.name}-${p.caption}-${cardLabel}`);
      actions.prepend(saveCard(url, name, image));
    }
    if (src) display(src);
    else if (p[kit]) {
      picture.textContent = '图片载入中';
      waitForCardImage(p[kit], picture, display, backup);
    } else picture.textContent = cardLabel + '待补';
    const previous = ALUMNI_DATA.find(person => person.successor?.team === p.team &&
      person.successor.id === p.id && Number(person.num) === Number(p.num));
    const back = () => album(true, p.key);
    if (previous) body.querySelector('.cup-caption').append(button(
      '看老 ' + previous.num + ' 号 · ' + previous.name, () => memory(previous.id, 0, back), 'cup-relay'));
    if (p.kind === 'memory') body.querySelector('.cup-caption').append(button(
      '查看原始档案', () => memory(p.id, 0, back), 'cup-relay'));
    step = delta => detail(players, (index + delta + players.length) % players.length, kit);
    body.querySelector('.cup-steps').append(button('上一张', () => step(-1)),
      button('返回图鉴', back), button('下一张', () => step(1)));
    if (players.length === 1) {
      body.querySelector('.cup-steps').firstElementChild.disabled = true;
      body.querySelector('.cup-steps').lastElementChild.disabled = true;
    }
  }

  function archiveIndex() {
    if (dialog.open) dialog.close();
    const section = document.getElementById('alumni-archive');
    section.focus({ preventScroll: true });
    section.scrollIntoView({ block: 'start' });
  }

  function currentCard(person) {
    const player = archiveSuccessor(person);
    if (!player) { archiveIndex(); return; }
    if (person.successor.team === ACTIVE_PROFILE.id) openCard(catalogue().find(p => p.team === ACTIVE_PROFILE.id && p.id === player.id));
    else location.assign(link('member', player.id, person.successor.team));
  }

  function memory(id, photo = 0, back = null) {
    const index = ALUMNI_DATA.findIndex(p => p.id === id);
    if (index < 0) { archiveIndex(); return; }
    const person = ALUMNI_DATA[index];
    const photos = archivePortraits(person, true);
    if (!photos.length) { archiveIndex(); return; }
    if (!Number.isInteger(photo) || !photos[photo]) photo = 0;
    const { src, label } = photos[photo];
    const successor = archiveSuccessor(person);
    show('memory', `球队记忆 · ${index + 1} / ${ALUMNI_DATA.length}`, `
      <div class="cup-detail">
        <div class="cup-picture"></div>
        <div class="cup-caption">
          <div class="cup-profile"><b>${escapeHtml(person.num)}</b><h3>${escapeHtml(person.name)}</h3></div>
          <p class="memory-status"></p>
          <p class="memory-note"></p>
          <div class="cup-buttons"></div><div class="cup-links"></div>
        </div>
      </div><div class="cup-steps"></div>`);
    const img = fullImage(src, person.name + '的' + label);
    body.querySelector('.cup-picture').append(img);
    body.querySelector('.memory-status').textContent = archiveStatus(person) + ' · ' + label;
    body.querySelector('.memory-note').textContent = person.caption;
    const buttons = body.querySelector('.cup-buttons');
    if (photos.length === 1) buttons.hidden = true;
    else photos.forEach((item, i) => {
      const b = button(item.label, () => memory(id, i, back));
      b.setAttribute('aria-pressed', String(i === photo));
      buttons.append(b);
    });
    const shared = new URL(link('memory', id));
    if (photo) shared.searchParams.set('photo', String(photo));
    addDuel('legacy-11', 'memory', person, src === person.avatarHome ? 'home' : 'away');
    body.querySelector('.cup-links').append(
      download(src, `${person.num}-${person.name}-${label}.${src.split('.').pop()}`, img),
      copyButton('复制档案链接', shared.href));
    if (successor) body.querySelector('.cup-caption').append(button(
      '看本届 ' + person.num + ' 号 · ' + successor.name, () => currentCard(person), 'cup-relay'));
    step = delta => memory(ALUMNI_DATA[(index + delta + ALUMNI_DATA.length) % ALUMNI_DATA.length].id, 0, back);
    body.querySelector('.cup-steps').append(button('上一位', () => step(-1)),
      button(back ? '返回图鉴' : '回到相册', back || archiveIndex), button('下一位', () => step(1)));
  }

  document.getElementById('alumni-grid').addEventListener('click', event => {
    const action = event.target.closest('button[data-memory]');
    if (!action) return;
    const person = ALUMNI_DATA.find(p => p.id === action.dataset.memory);
    if (!person) return;
    if (action.dataset.successor) currentCard(person);
    else memory(person.id, Number(action.dataset.photo));
  });

  function posterView(index = 2) {
    const poster = posters[index];
    show('poster', '星辰杯决赛 · 全队海报', `
      <div class="cup-print"></div>
      <div class="cup-editions"></div>
      <p class="cup-credits">之翼 15 人 · 只因 18 人<br>领队 许俊秋　教练 孟红历　随队 陈炫</p>
      <div class="cup-links"></div>`);
    body.querySelector('.cup-print').append(fullImage(poster.src, '36 人决赛海报 · ' + poster.name));
    posters.forEach((item, i) => {
      const btn = button(item.name, () => posterView(i));
      btn.setAttribute('aria-pressed', String(index === i));
      body.querySelector('.cup-editions').append(btn);
    });
    body.querySelector('.cup-links').append(download(poster.src, `星辰杯决赛-${poster.name}.webp`, body.querySelector('.cup-full')),
      copyButton('复制海报链接', link('poster', index + 1)));
    step = delta => posterView((index + delta + posters.length) % posters.length);
  }

  function startQuiz() {
    const questions = cupQuestions(cupMembers());
    if (!questions.length) {
      show('quiz', '猜队友', '<p>本队需要至少 4 张蓝卡才能开始。</p>');
      return;
    }
    const missed = [];
    let score = 0;
    function ask(index) {
      const {answer, options} = questions[index];
      show('quiz', `猜队友 · ${ACTIVE_PROFILE.name}`, `
        <div class="cup-progress"><strong>第 ${index + 1} / ${questions.length} 题</strong><span>答对 ${score} 题</span></div>
        <div class="cup-question"></div>
        <h3>这位队友是谁？</h3>
        <div class="cup-options"></div>
        <p role="status" class="cup-feedback"></p>`);
      const picture = body.querySelector('.cup-question');
      picture.innerHTML = renderImageTag('cup-thumb', answer.src, getDefaultPlayerAvatar(answer, 'away'), '待猜球员的蓝卡');
      const choices = body.querySelector('.cup-options');
      const feedback = body.querySelector('.cup-feedback');
      let answered = false;
      for (const option of options) {
        const btn = button(option.name, () => {
          if (answered) return;
          answered = true;
          const correct = option === answer;
          if (correct) score++;
          else missed.push(answer);
          for (const [i, choice] of Array.from(choices.children).entries()) {
            choice.disabled = true;
            if (options[i] === answer) choice.dataset.result = 'right';
            else if (choice === btn) choice.dataset.result = 'wrong';
          }
          body.querySelector('.cup-progress span').textContent = `答对 ${score} 题`;
          feedback.textContent = `${correct ? '答对了！' : '正确答案是 '}${answer.num} 号 ${answer.name}`;
          const last = index === questions.length - 1;
          const next = button(last ? '看成绩' : '下一题', () => last ? finish() : ask(index + 1), 'cup-primary cup-next');
          body.append(next);
          next.focus({ preventScroll: true });
          if (next.getBoundingClientRect().bottom > body.getBoundingClientRect().bottom) next.scrollIntoView({block:'nearest'});
        });
        choices.append(btn);
      }
    }
    function finish() {
      let best = score;
      let saved = false;
      try {
        best = Math.max(score, Number(localStorage.getItem(bestKey)) || 0);
        localStorage.setItem(bestKey, String(best));
        saved = true;
      } catch { /* A private browser can still play the entire round. */ }
      show('result', '猜队友 · 本轮成绩', `
        <div class="cup-score">${uiIcon('trophy')}<strong>${score} / ${questions.length}</strong>
        <h3>${missed.length ? '再认一认这几位队友' : '全对！你真懂' + ACTIVE_PROFILE.name}</h3>
        ${saved ? `<p>本机最佳 ${best} 题</p>` : ''}</div>
        <div class="cup-missed"></div><div class="cup-links"></div>`);
      for (const p of missed) {
        const item = document.createElement('div');
        item.innerHTML = renderImageTag('cup-thumb', p.src, getDefaultPlayerAvatar(p, 'away')) + `<span>${escapeHtml(p.num)} ${escapeHtml(p.name)}</span>`;
        body.querySelector('.cup-missed').append(item);
      }
      body.querySelector('.cup-links').append(button('再来一轮', startQuiz, 'cup-primary'),
        copyButton('复制战绩', `我在${ACTIVE_PROFILE.name}猜队友答对了 ${score}/${questions.length} 题，你来试试！\n${link('quiz')}`));
    }
    ask(0);
  }

  const actions = { poster: () => posterView(), quiz: startQuiz, album: () => album() };
  for (const btn of document.querySelectorAll('[data-cup]')) {
    if (!Object.hasOwn(actions, btn.dataset.cup)) continue;
    btn.hidden = false;
    btn.addEventListener('click', actions[btn.dataset.cup]);
  }
  document.getElementById('cup-close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', event => {
    if (event.target === dialog) {
      const rect = dialog.getBoundingClientRect();
      if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) dialog.close();
    }
  });
  dialog.addEventListener('close', () => {
    step = null;
    body.replaceChildren();
    const url = new URL(location.href);
    if (url.searchParams.has('cup')) {
      url.searchParams.delete('cup');
      url.searchParams.delete('card');
      url.searchParams.delete('photo');
      history.replaceState(history.state, '', url.href);
    }
    const prev = opener;
    opener = null;
    if (prev && prev.isConnected && typeof prev.focus === 'function') prev.focus({ preventScroll: true });
  });
  dialog.addEventListener('keydown', event => {
    if (step && ['ArrowLeft', 'ArrowRight'].includes(event.key) && event.target.tagName !== 'INPUT') {
      event.preventDefault();
      step(event.key === 'ArrowLeft' ? -1 : 1);
    }
  });
  body.addEventListener('touchstart', e => {
    swipe = step && e.touches.length === 1 ? e.touches[0] : null;
  }, { passive: true });
  body.addEventListener('touchend', e => {
    if (!swipe || !step) return;
    const delta = e.changedTouches[0].clientX - swipe.clientX;
    if (Math.abs(delta) > 55 && Math.abs(delta) > 2 * Math.abs(e.changedTouches[0].clientY - swipe.clientY)) step(delta > 0 ? -1 : 1);
    swipe = null;
  }, { passive: true });

  function showFromPitch(e) {
    if (canEdit()) return;
    const card = e.target.closest('.player-card, .bench-item, .legend-item, .staff-item');
    if (!card) return;
    if (PLAYER_COUNT !== 11 && card.matches('.legend-item')) return;
    if (e.type === 'keydown') {
      if (!['Enter',' '].includes(e.key)) return;
      e.preventDefault();
    }
    let kind = 'player', player;
    if (card.matches('.player-card')) player = SQUAD_DATA.starters[card.dataset.starterIndex];
    else if (card.matches('.bench-item')) player = SQUAD_DATA.bench[card.dataset.benchIndex];
    else if (card.matches('.legend-item')) {
      kind = 'legend';
      player = LEGENDS_DATA[card.querySelector('[data-legend-index]').dataset.legendIndex];
    } else {
      kind = card.dataset.swapValue ? 'coach' : 'manager';
      player = kind === 'coach' ? COACH_DATA : MANAGER_DATA;
    }
    const selected = cupPitchCard(catalogue(true), ACTIVE_PROFILE.id, kind, player);
    if (selected) openCard(selected, currentKit);
  }
  poster.addEventListener('click', showFromPitch);
  poster.addEventListener('keydown', showFromPitch);
  openRequestedCupView = () => {
    if (memberPhotoRequested) return;
    const params = new URLSearchParams(location.search);
    const view = params.get('cup');
    const card = params.get('card');
    if (view === 'memory') {
      memory(card, Number(params.get('photo')));
    } else if (view === 'poster') {
      const index = Number(card) - 1;
      posterView(Number.isInteger(index) && posters[index] ? index : 2);
    } else {
      if (view === 'album' || view === 'quiz') actions[view]();
      if (view === 'member') openCard(catalogue().find(p => p.team === ACTIVE_PROFILE.id && p.id === card));
      if (view === 'blue' || view === 'red') {
        openCard(cupLinkedCard(catalogue(true), ACTIVE_PROFILE.id, card), view === 'blue' ? 'away' : 'home');
      }
    }
  };
}
let openRequestedCupView;
if (typeof module === 'object' && module.exports) {
  module.exports = { cupShuffle, cupQuestions, cupPublicLink, cupCatalogue, cupLinkedCard, cupPitchCard, cupSearch, cupJerseySources };
}
