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
  const pool = [...new Map(players.filter(p => p.src && p.name).map(p => [p.name, p])).values()];
  if (pool.length < 4) return [];
  return cupShuffle(pool, random).slice(0, 5).map(answer => {
    const others = cupShuffle(pool.filter(p => p !== answer), random).slice(0, 3);
    return { answer, options: cupShuffle([...others, answer], random) };
  });
}

function cupPublicLink(href, team, view, card) {
  // Never forward a photo invitation, private fragment or other query string.
  const url = new URL(href);
  url.hash = '';
  url.search = '';
  url.searchParams.set('team', team);
  url.searchParams.set('cup', view);
  if (card != null) url.searchParams.set('card', String(card));
  return url.href;
}

function cupMembers() {
  return [...SQUAD_DATA.starters, ...SQUAD_DATA.bench].map((player, index) => ({
    ...player, starter: index < PLAYER_COUNT, src: resolveImageSource(player.avatarAway)
  })).sort((a, b) => Number(a.num) - Number(b.num));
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
  const link = (view, card, team = ACTIVE_PROFILE.id) => cupPublicLink(location.href, team, view, card);
  let step = null;
  let query = '';
  let scroll = 0;
  let swipe;

  function show(view, heading, markup) {
    step = null;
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
          image.src = photo.url;
          a.href = photo.url;
          a.textContent = '保存图片';
          a.onclick = null;
        } catch {
          a.textContent = '重试加载原图';
          a.href = '#';
          a.onclick = e => { e.preventDefault(); prepare(); };
        } finally {
          a.removeAttribute('aria-busy');
        }
      };
      prepare();
    } else a.href = src;
    return a;
  }
  function fullImage(src, alt) {
    const img = new Image();
    img.alt = alt;
    img.className = 'cup-full';
    img.decoding = 'async';
    const source = window.LaoheSourcePhotos;
    if (source?.matches(src)) {
      const preview = getPortraitPreview(src);
      if (preview) img.src = preview;
    } else img.src = src;
    return img;
  }

  function album(restore = false) {
    const players = cupMembers();
    const other = ACTIVE_PROFILE.id === 'wings-8' ? 'zhiyin-8' : 'wings-8';
    if (!restore) { query = ''; scroll = 0; }
    show('album', '球员图鉴', `
      <div class="cup-filter">
        <strong>${ACTIVE_PROFILE.name} · ${players.length} 人</strong>
        <a href="${escapeAttr(link('album', null, other))}">看${LaoheCompetition.profiles[other].name}</a>
      </div>
      <input class="cup-search" type="search" placeholder="输入姓名或球衣号码" aria-label="搜索蓝卡">
      <div class="cup-grid"></div>`);
    const grid = body.querySelector('.cup-grid');
    const search = body.querySelector('.cup-search');
    function filter() {
      query = search.value;
      grid.replaceChildren();
      const term = query.trim().replace(/^#/, '');
      for (const p of players) {
        if (!p.name.includes(term) && !String(p.num).includes(term)) continue;
        const item = button('', () => {
          scroll = body.scrollTop;
          detail(p.id);
        }, 'cup-tile');
        item.innerHTML = (p.src ? renderImageTag('cup-thumb', p.src) : '<span class="cup-empty">待补蓝卡</span>') +
          `<span><b>${escapeHtml(p.num)}</b> ${escapeHtml(p.name)}${p.captain ? '<em>队长</em>' : ''}</span>`;
        grid.appendChild(item);
      }
      if (!grid.children.length) grid.textContent = '未找到队员，试试姓名或号码。';
    }
    search.value = query;
    search.addEventListener('input', filter);
    filter();
    body.scrollTop = scroll;
  }

  function detail(id, kit = 'away') {
    const players = cupMembers();
    const index = players.findIndex(p => p.id === id);
    if (index < 0) { album(); return; }
    const p = players[index];
    const home = resolveImageSource(p.avatarHome || p.avatar);
    const src = kit === 'away' ? p.src : home;
    const position = p.starter ? ['首发', p.role || p.pos].filter(Boolean).join(' · ') : '替补';
    const status = { injured: '受伤', suspended: '停赛', red: '红牌', yellow: '黄牌' }[p.status];
    show('card', `${ACTIVE_PROFILE.name} · ${index + 1} / ${players.length}`, `
      <div class="cup-detail">
        <div class="cup-picture"></div>
        <div class="cup-caption">
          <div class="cup-profile"><b>${escapeHtml(p.num)}</b><h3>${escapeHtml(p.name)}</h3></div>
          <p>${escapeHtml([p.captain && '队长', position, status].filter(Boolean).join(' · '))}</p>
          <div class="cup-buttons"></div>
          <div class="cup-links"></div>
        </div>
      </div><div class="cup-steps"></div>`);
    const picture = body.querySelector('.cup-picture');
    if (src) picture.append(fullImage(src, p.name + (kit === 'away' ? '的蓝卡' : '的红卡')));
    else picture.textContent = kit === 'away' ? '蓝卡待补' : '红卡待补';
    const kits = body.querySelector('.cup-buttons');
    for (const [key, label, image] of [['away','客场蓝',p.src], ['home','主场红',home]]) {
      const btn = button(label + (image ? '' : ' · 待补'), () => detail(id, key));
      btn.setAttribute('aria-pressed', String(kit === key));
      btn.disabled = !image;
      kits.append(btn);
    }
    const actions = body.querySelector('.cup-links');
    if (src && /^assets\/.+\.(?:webp|jpe?g|png)$/i.test(src)) {
      actions.append(download(src, `${p.num}-${p.name}-${kit === 'away' ? '蓝卡' : '红卡'}.${src.split('.').pop()}`, picture.firstElementChild));
    }
    actions.append(copyButton('复制卡片链接', link(kit === 'away' ? 'blue' : 'red', p.num)));
    const previous = ALUMNI_DATA.find(person => person.successor?.team === ACTIVE_PROFILE.id &&
      person.successor.id === p.id && Number(person.num) === Number(p.num));
    if (previous) body.querySelector('.cup-caption').append(button(
      '看老 ' + previous.num + ' 号 · ' + previous.name, () => memory(previous.id), 'cup-relay'));
    step = delta => detail(players[(index + delta + players.length) % players.length].id, kit);
    body.querySelector('.cup-steps').append(button('上一张', () => step(-1)),
      button('返回图鉴', () => album(true)), button('下一张', () => step(1)));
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
    if (person.successor.team === ACTIVE_PROFILE.id) detail(player.id);
    else location.assign(link('member', player.id, person.successor.team));
  }

  function memory(id, photo = 0) {
    const index = ALUMNI_DATA.findIndex(p => p.id === id);
    if (index < 0) { archiveIndex(); return; }
    const person = ALUMNI_DATA[index];
    const photos = archivePortraits(person);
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
      const b = button(item.label, () => memory(id, i));
      b.setAttribute('aria-pressed', String(i === photo));
      buttons.append(b);
    });
    const shared = new URL(link('memory', id));
    if (photo) shared.searchParams.set('photo', String(photo));
    body.querySelector('.cup-links').append(
      download(src, `${person.num}-${person.name}-${label}.${src.split('.').pop()}`, img),
      copyButton('复制档案链接', shared.href));
    if (successor) body.querySelector('.cup-caption').append(button(
      '看本届 ' + person.num + ' 号 · ' + successor.name, () => currentCard(person), 'cup-relay'));
    step = delta => memory(ALUMNI_DATA[(index + delta + ALUMNI_DATA.length) % ALUMNI_DATA.length].id);
    body.querySelector('.cup-steps').append(button('上一位', () => step(-1)),
      button('回到相册', archiveIndex), button('下一位', () => step(1)));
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
      picture.innerHTML = renderImageTag('cup-thumb', answer.src, '', '待猜球员的蓝卡');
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
        item.innerHTML = renderImageTag('cup-thumb', p.src) + `<span>${escapeHtml(p.num)} ${escapeHtml(p.name)}</span>`;
        body.querySelector('.cup-missed').append(item);
      }
      body.querySelector('.cup-links').append(button('再来一轮', startQuiz, 'cup-primary'),
        copyButton('复制战绩', `我在${ACTIVE_PROFILE.name}猜队友答对了 ${score}/${questions.length} 题，你来试试！\n${link('quiz')}`));
    }
    ask(0);
  }

  const actions = { poster: () => posterView(), quiz: startQuiz, album: () => album() };
  for (const btn of document.querySelectorAll('[data-cup]')) {
    btn.hidden = PLAYER_COUNT !== 8 && btn.dataset.cup !== 'poster';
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
    if (canEdit() || PLAYER_COUNT !== 8) return;
    const card = e.target.closest('.player-card, .bench-item');
    if (!card) return;
    if (e.type === 'keydown') {
      if (!['Enter',' '].includes(e.key)) return;
      e.preventDefault();
    }
    const player = card.matches('.player-card') ? SQUAD_DATA.starters[card.dataset.starterIndex] : SQUAD_DATA.bench[card.dataset.benchIndex];
    query = '';
    scroll = 0;
    detail(player.id, currentKit);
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
    } else if (PLAYER_COUNT === 8) {
      if (view === 'album' || view === 'quiz') actions[view]();
      if (view === 'member') detail(card);
      if (view === 'blue' || view === 'red') {
        const player = cupMembers().find(p => String(p.num) === card);
        if (player) detail(player.id, view === 'blue' ? 'away' : 'home');
        else album();
      }
    }
  };
}
let openRequestedCupView;
if (typeof module === 'object' && module.exports) module.exports = { cupShuffle, cupQuestions, cupPublicLink };
