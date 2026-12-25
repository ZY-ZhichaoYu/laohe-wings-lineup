'use strict';
const crypto = require('node:crypto');
const WEEK = 7 * 24 * 60 * 60 * 1000;
const MAX_BYTES = 720 * 1024;

function reject(code, message) {
  throw Object.assign(new Error(message), { code });
}

function identify(player) {
  return player.id || 'player-' + Array.from(String(player.name || '').trim().normalize('NFKC'),
    char => char.codePointAt(0).toString(16)).join('-');
}

function findPlayer(snapshot, id) {
  const squad = snapshot?.squadData;
  const matches = [...(squad?.starters || []), ...(squad?.bench || [])].filter(p => identify(p) === id);
  if (matches.length !== 1) reject('PLAYER_NOT_FOUND', '球员名单已变更，请联系管理员重新生成链接。');
  return matches[0];
}

function signature(payload, secret) {
  return crypto.createHmac('sha256', secret).update('member-portrait-v1.').update(payload).digest();
}

function issueInvite(workspaceId, playerId, secret) {
  const expires = Date.now() + WEEK;
  const payload = Buffer.from(JSON.stringify([workspaceId, playerId, expires])).toString('base64url');
  return { token: payload + '.' + signature(payload, secret).toString('base64url'), expiresAt: new Date(expires).toISOString() };
}

function checkInvite(token, workspaceId, secret) {
  const validCharacters = /^[A-Za-z0-9_-]{1,800}\.[A-Za-z0-9_-]{43}$/;
  if (!secret || typeof token !== 'string' || !validCharacters.test(token)) reject('INVALID_INVITE', '个人换照链接无效。');
  const [payload, sig] = token.split('.');
  if (!crypto.timingSafeEqual(Buffer.from(sig, 'ascii'), Buffer.from(signature(payload, secret).toString('base64url'), 'ascii'))) {
    reject('INVALID_INVITE', '个人换照链接无效。');
  }
  const [team, id, expires] = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
  if (team !== workspaceId) reject('INVALID_INVITE', '此换照链接属于另一支球队。');
  if (expires <= Date.now()) reject('INVITE_EXPIRED', '个人换照链接已过期，请联系管理员重新生成。');
  return { id, expiresAt: new Date(expires).toISOString() };
}

function photoVersion(player, kit) {
  const photo = kit === 'home' ? player.avatarHome || player.avatar || '' : player.avatarAway || '';
  return crypto.createHash('sha256').update(photo).digest('hex');
}

function versions(player) {
  return { home: photoVersion(player, 'home'), away: photoVersion(player, 'away') };
}

// Browsers submit a resized JPEG. Check actual format and dimensions and strip EXIF/APP/COM metadata before storing it.
function jpegBytes(data) {
  const prefix = 'data:image/jpeg;base64,';
  if (typeof data !== 'string' || !data.startsWith(prefix) || data.length > prefix.length + Math.ceil(MAX_BYTES / 3) * 4) {
    reject('INVALID_IMAGE', '请选择处理后不超过 720 KB 的 JPEG 照片。');
  }
  const encoded = data.slice(prefix.length);
  const b = Buffer.from(encoded, 'base64');
  if (b.length > 10 && b.length <= MAX_BYTES && b.toString('base64') === encoded &&
      b.readUInt16BE(0) === 0xffd8 && b.readUInt16BE(b.length - 2) === 0xffd9) {
    let dimensionsOk = false;
    const kept = [b.subarray(0, 2)];
    for (let pos = 2; pos + 4 < b.length && b[pos] === 0xff;) {
      const marker = b[pos + 1];
      const len = b.readUInt16BE(pos + 2);
      if (len < 2 || pos + 2 + len > b.length - 2) break;
      if ([0xc0, 0xc1, 0xc2].includes(marker) && len >= 11) {
        const height = b.readUInt16BE(pos + 5), width = b.readUInt16BE(pos + 7);
        dimensionsOk = height > 0 && width > 0 && height <= 1280 && width <= 1280;
      }
      if (marker === 0xda) {
        if (!dimensionsOk || len < 8 || pos + 2 + len >= b.length - 2) break;
        let clean = true;
        for (let i = pos + 2 + len; i < b.length - 2; i++) {
          if (b[i] === 0xff) {
            const next = b[++i];
            // Allow byte-stuffing (0x00) and restart markers (0xD0..0xD7) inside entropy scan
            if (next !== 0x00 && (next < 0xd0 || next > 0xd7)) { clean = false; break; }
          }
        }
        if (!clean) break;
        kept.push(b.subarray(pos));
        return Buffer.concat(kept);
      }
      // Strip EXIF/ICC/XMP/COM metadata segments (APP1..APP15, COM)
      const isMetadata = (marker >= 0xe1 && marker <= 0xef) || marker === 0xfe;
      if (!isMetadata) kept.push(b.subarray(pos, pos + 2 + len));
      pos += 2 + len;
    }
  }
  reject('INVALID_IMAGE', '照片格式或尺寸无效，请重新选择照片。');
}

async function handlePhotoAction({ input, workspace, secret, isAdmin, getSnapshot, upload, mutate }) {
  try {
    if (input.action === 'createPhotoInvite') {
      if (!isAdmin || !secret) reject('EDIT_SECRET_REQUIRED', '请先以管理员身份解锁。');
      const player = findPlayer(await getSnapshot(), input.playerId);
      return { ok: true, ...issueInvite(workspace.workspaceId, identify(player), secret) };
    }
    const invite = checkInvite(input.token, workspace.workspaceId, secret);
    const player = findPlayer(await getSnapshot(), invite.id);
    if (input.action === 'readPhotoInvite') {
      return { ok: true, expiresAt: invite.expiresAt, player: { id: invite.id, name: player.name, num: player.num }, photoVersions: versions(player) };
    }
    const kit = input.kit;
    if (kit !== 'home' && kit !== 'away') reject('INVALID_KIT', '请选择主场或客场。');
    const bytes = jpegBytes(input.imageData);
    const digest = crypto.createHash('sha256').update(bytes).digest('hex');
    const personKey = crypto.createHash('sha256').update(invite.id).digest('hex').slice(0, 32);
    const path = `portraits/${workspace.workspaceId}/${personKey}/${kit}/${digest}.jpg`;
    const field = kit === 'home' ? 'avatarHome' : 'avatarAway';
    const sameUpload = p => typeof p[field] === 'string' && p[field].startsWith('cloud://') && p[field].endsWith('/' + path);
    const validateVersion = p => {
      if (!sameUpload(p) && photoVersion(p, kit) !== input.expectedPhotoVersion) reject('PHOTO_CHANGED', '这张照片已更新，请重新核对后提交。');
    };
    validateVersion(player);
    if (sameUpload(player)) return { ok: true, photoVersions: versions(player) };
    const fileID = await upload(path, bytes);
    const result = await mutate(snapshot => {
      checkInvite(input.token, workspace.workspaceId, secret);
      const current = findPlayer(snapshot, invite.id);
      validateVersion(current);
      current[field] = fileID;
      return versions(current);
    });
    return result.ok ? { ok: true, updatedAt: result.updatedAt.toISOString(), photoVersions: result.mutateResult } : result;
  } catch (error) {
    const known = ['PLAYER_NOT_FOUND','EDIT_SECRET_REQUIRED','INVALID_INVITE','INVITE_EXPIRED','INVALID_KIT','INVALID_IMAGE','PHOTO_CHANGED'];
    return known.includes(error.code) ? { ok: false, code: error.code, message: error.message } :
      { ok: false, code: 'PHOTO_SAVE_FAILED', message: '云端照片操作未完成，请稍后重试。' };
  }
}
module.exports = { handlePhotoAction };
