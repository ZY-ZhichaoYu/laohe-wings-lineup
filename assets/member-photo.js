/* The private link never becomes a team navigation URL or a saved lineup field. */
let memberPhotoToken = '';
let memberPhotoRequested = false;
{
  const entry = new URL(location.href);
  const hasFragment = entry.hash.startsWith('#photo-invite=');
  memberPhotoRequested = hasFragment || entry.searchParams.get('open') === 'member-photo';
  if (memberPhotoRequested) {
    if (hasFragment) memberPhotoToken = entry.hash.slice('#photo-invite='.length);
    entry.searchParams.delete('open');
    entry.hash = '';
    history.replaceState(history.state, '', entry.pathname + entry.search);
  }
}

function tokenFromPersonalPhotoLink(text, page, team) {
  let url;
  try { url = new URL(text.trim()); } catch { return ''; }
  if (url.origin !== page.origin || url.pathname !== page.pathname ||
      url.username || url.password || url.searchParams.getAll('team').length !== 1 ||
      url.searchParams.get('team') !== team) return '';
  const match = /^#photo-invite=([A-Za-z0-9_-]{1,800}\.[A-Za-z0-9_-]{43})$/.exec(url.hash);
  return match ? match[1] : '';
}

async function callPhotoAction(action, fields) {
  const result = normalizePublishResult(await callPublishHttp({
    action, docId: CLOUDBASE_CONFIG.currentDocId, workspaceId: ACTIVE_PROFILE.id, ...fields
  }));
  if (!result || result.ok !== true) {
    const error = new Error(result?.message || '请检查网络，再试一次。');
    error.code = result?.code;
    throw error;
  }
  return result;
}

function updatePhotoInviteAccess() {
  const admin = document.getElementById('member-invite-admin');
  if (!admin) return;
  admin.hidden = !(isCloudPublishReady() && canEdit());
  if (admin.hidden) {
    admin.querySelector('output').hidden = true;
    admin.querySelector('input').value = '';
  }
}

function refreshPhotoInvitePlayers(players) {
  const select = document.getElementById('member-invite-player');
  if (!select) return;
  const previous = select.value;
  const options = [new Option('选择队员', '')];
  players.slice().sort((a,b) => Number(a.num) - Number(b.num)).forEach(player => {
    if (!player.name) return;
    const key = player.id || LaoheCompetition.playerId(player.name);
    options.push(new Option(`#${player.num} ${player.name}`, key));
  });
  select.replaceChildren(...options);
  if (options.some(option => option.value === previous)) select.value = previous;
  else select.dispatchEvent(new Event('change'));
}

function setupMemberPhotoUI(roster) {
  const admin = document.createElement('div');
  admin.id = 'member-invite-admin';
  admin.className = 'member-invite-admin';
  admin.hidden = true;
  admin.innerHTML = '<label for="member-invite-player">邀请队员自己换照</label><select class="ctrl-select" id="member-invite-player"></select><button type="button" class="ctrl-btn" id="member-invite-create">生成个人换照链接</button><output hidden><label for="member-invite-url">发给这名队员的专用链接</label><input class="ctrl-input" id="member-invite-url" readonly><button type="button" class="ctrl-btn" id="member-invite-copy">复制链接</button></output><p class="help" role="status"></p>';
  roster.appendChild(admin);
  const select = admin.querySelector('select');
  const create = document.getElementById('member-invite-create');
  const output = admin.querySelector('output');
  const linkInput = admin.querySelector('input');
  const message = admin.querySelector('[role=status]');
  select.addEventListener('change', () => {
    output.hidden = true;
    linkInput.value = '';
    message.textContent = '';
  });
  create.addEventListener('click', async () => {
    if (!canEdit() || !isCloudPublishReady()) return;
    const playerId = select.value;
    if (!playerId) {
      message.textContent = '先选择要邀请的队员。';
      select.focus();
      return;
    }
    create.disabled = true;
    output.hidden = true;
    linkInput.value = '';
    message.textContent = '正在生成链接…';
    try {
      const result = await callPhotoAction('createPhotoInvite', { playerId, editToken });
      if (!result.token) throw new Error('链接生成失败，请重试。');
      if (select.value !== playerId || !canEdit()) return;
      const share = new URL(location.pathname, location.origin);
      share.searchParams.set('team', ACTIVE_PROFILE.id);
      share.searchParams.set('open', 'member-photo');
      share.hash = 'photo-invite=' + encodeURIComponent(result.token);
      linkInput.value = share.href;
      output.hidden = false;
      message.textContent = '链接有效期 7 天，只能更换这名队员在本队的照片。';
    } catch (error) {
      message.textContent = '生成失败。' + error.message;
    } finally {
      create.disabled = false;
    }
  });
  document.getElementById('member-invite-copy').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(linkInput.value);
      message.textContent = '链接已复制，可以私发给这名队员。';
    } catch {
      linkInput.focus();
      linkInput.select();
      message.textContent = '已选中链接，请复制后私发给队员。';
    }
  });
  updatePhotoInviteAccess();
  if (memberPhotoRequested) openMemberPhotoForm();
}

function openMemberPhotoForm() {
  const panel = document.getElementById('member-photo-panel');
  const form = document.getElementById('member-photo-form');
  const name = document.getElementById('member-photo-name');
  const file = document.getElementById('member-photo-file');
  const preview = document.getElementById('member-photo-preview');
  const status = document.getElementById('member-photo-status');
  const submit = document.getElementById('member-photo-submit');
  const retry = document.getElementById('member-photo-retry');
  const close = document.getElementById('member-photo-close');
  const recovery = document.getElementById('member-photo-recovery');
  const originalLink = document.getElementById('member-photo-original-link');
  let portrait = '';
  let photoVersions;
  let selection = 0;
  let pending = false;
  panel.hidden = false;
  panel.scrollIntoView({ block: 'start' });
  document.getElementById('member-photo-title').focus({ preventScroll: true });

  function clearSelection() {
    selection++;
    portrait = '';
    file.value = '';
    preview.removeAttribute('src');
    preview.hidden = true;
    submit.disabled = true;
  }
  async function verify(changed = false) {
    retry.hidden = true;
    status.textContent = '正在验证换照链接…';
    try {
      const result = await callPhotoAction('readPhotoInvite', { token: memberPhotoToken });
      if (!memberPhotoToken) return;
      if (!result.player?.name || !result.photoVersions) throw new Error('无法确认这名队员的照片版本，请重新打开链接。');
      photoVersions = result.photoVersions;
      name.textContent = `${ACTIVE_PROFILE.name} · #${result.player.num} ${result.player.name}`;
      form.hidden = false;
      submit.disabled = !portrait;
      status.textContent = changed ? '这套球衣的照片刚被更换。请核对队员和预览，仍要替换时再点确认上传。' : '';
    } catch (error) {
      if (!memberPhotoToken) return;
      status.textContent = '无法打开换照链接。' + error.message;
      retry.hidden = false;
    }
  }
  retry.addEventListener('click', () => verify(Boolean(portrait)));
  function useOriginalLink(text) {
    originalLink.value = '';
    const token = tokenFromPersonalPhotoLink(text, location, ACTIVE_PROFILE.id);
    if (!token) {
      status.textContent = '请复制领队发来的本队完整换照链接，包括井号后面的内容。';
      originalLink.focus();
      return;
    }
    memberPhotoToken = token;
    recovery.hidden = true;
    document.getElementById('member-photo-title').focus({ preventScroll: true });
    verify();
  }
  recovery.addEventListener('submit', event => {
    event.preventDefault();
    useOriginalLink(originalLink.value);
  });
  originalLink.addEventListener('paste', event => {
    const text = event.clipboardData?.getData('text/plain');
    if (text) {
      event.preventDefault();
      useOriginalLink(text);
    }
  });
  close.addEventListener('click', () => {
    memberPhotoToken = '';
    memberPhotoRequested = false;
    originalLink.value = '';
    clearSelection();
    panel.hidden = true;
    setMobileWorkspaceView('lineup');
    location.hash = 'poster-stage';
    document.getElementById('poster-stage').focus();
  });
  form.querySelectorAll('input[type=radio]').forEach(radio => radio.addEventListener('change', () => {
    clearSelection();
    status.textContent = '';
  }));
  file.addEventListener('change', async () => {
    const chosen = file.files[0];
    const version = ++selection;
    portrait = '';
    submit.disabled = true;
    preview.hidden = true;
    if (!chosen) { status.textContent = ''; return; }
    status.textContent = '正在准备照片…';
    try {
      const image = await prepareMemberPortrait(chosen);
      if (selection !== version) return;
      portrait = image;
      preview.src = image;
      preview.hidden = false;
      submit.disabled = false;
      status.textContent = '';
    } catch (error) {
      if (selection === version) status.textContent = error.message || '无法读取图片，请重新选择。';
    }
  });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (pending || !portrait || !photoVersions || !memberPhotoToken) return;
    const kit = form.elements['member-kit'].value;
    pending = true;
    form.querySelector('fieldset').disabled = true;
    close.disabled = file.disabled = submit.disabled = true;
    status.textContent = '正在上传照片…';
    try {
      const result = await callPhotoAction('updateMemberPhoto', {
        token: memberPhotoToken, kit, imageData: portrait, expectedPhotoVersion: photoVersions[kit]
      });
      photoVersions = result.photoVersions;
      clearSelection();
      status.textContent = `${kit === 'home' ? '主场' : '客场'}照片已更新。可以继续上传另一套球衣的照片。`;
      if (cloudSyncState.initialized) fetchLatestCloudRecord().then(reconcileLatestCloudRecord).catch(() => {});
    } catch (error) {
      if (error.code === 'PHOTO_CHANGED' || String(error.message).startsWith('PHOTO_CHANGED')) {
        photoVersions = null;
        await verify(true);
      } else {
        status.textContent = '上传未确认。' + error.message;
      }
    } finally {
      pending = false;
      form.querySelector('fieldset').disabled = close.disabled = file.disabled = false;
      submit.disabled = !portrait || !photoVersions;
    }
  });
  if (memberPhotoToken) verify();
  else {
    recovery.hidden = false;
    name.textContent = ACTIVE_PROFILE.name;
  }
}
