'use strict';

const { createHash } = require('node:crypto');
const { clubStore } = require('./club-store');

// Keep the three providers in disjoint namespaces. A caller-supplied name,
// shirt, display tag, request body or a previous invocation is never a login.
function identityKey(uid, source) {
  const issuer = source === 'account' ? 'cloudbase' : source;
  return 'u_' + createHash('sha256').update(issuer + '|' + uid).digest('hex').slice(0,28);
}

// A new browser already holds a CloudBase anonymous session for reading the
// roster. Verify its short-lived bearer on the original issuer's fixed host.
// This channel can ONLY yield a guest, even if given a non-guest bearer.
const guestIssuer = 'https://laohe-wings-lineup-d3cz65831519b.api.tcloudbasegateway.com/auth/v1/user/me';
async function visitorUid(event, send = globalThis.fetch) {
  const headers = event?.headers;
  const bearer = headers?.authorization || headers?.Authorization;
  if (event?.httpMethod !== 'POST' || !event.body ||
      typeof bearer !== 'string' || !/^Bearer [A-Za-z0-9._~+/=-]{20,8192}$/.test(bearer)) return '';
  const res = await send(guestIssuer, {
    method:'GET', headers:{ Authorization:bearer }, signal:AbortSignal.timeout(4500),
    redirect:'error', credentials:'omit'
  });
  if (res.status !== 200) return '';
  const user = await res.json();
  return typeof user?.sub === 'string' && /^[\w:@.-]{6,160}$/.test(user.sub) ? user.sub : '';
}

// The generic HTTP route and the username SDK route cannot call the native
// handler. Only the mini-program entry point invokes this adapter.
async function handleVisitor({ app, event, input, store, send }) {
  try {
    const uid = await visitorUid(event,send);
    if (!uid) return { ok:false, code:'GUEST_EXPIRED' };
    const { runClub } = require('./club');
    return { ok:true, ...await runClub(store || clubStore(app.database()),uid,input,'guest') };
  } catch (error) {
    return { ok:false, code:error.clubCode || 'UNAVAILABLE' };
  }
}

// Clients crop to a small, square, baseline JPEG. Do not accept arbitrary
// links, PNG/SVG data URLs, EXIF, comments or multi-frame payloads as avatars.
function avatarData(value) {
  if (value === '') return '';
  const invalid = () => { throw Object.assign(new Error('AVATAR'),{ clubCode:'AVATAR' }); };
  const prefix = 'data:image/jpeg;base64,';
  if (typeof value !== 'string' || !value.startsWith(prefix) || value.length > 16408) invalid();
  const data = value.slice(prefix.length);
  const bytes = Buffer.from(data,'base64');
  if (bytes.length < 150 || bytes.length > 12288 || bytes.toString('base64') !== data ||
      bytes[0] !== 255 || bytes[1] !== 216 || bytes.at(-2) !== 255 || bytes.at(-1) !== 217) invalid();
  let frame = false;
  let quant = false;
  let huffman = false;
  const image = [bytes.subarray(0,2)];
  let pos = 2;
  while (pos + 4 < bytes.length) {
    if (bytes[pos++] !== 255) invalid();
    const marker = bytes[pos++];
    const size = bytes.readUInt16BE(pos);
    if (size < 2 || pos+size > bytes.length-2) invalid();
    if (marker === 226 && size >= 16 && bytes.toString('ascii',pos+2,pos+14) === 'ICC_PROFILE\0') {
      // Chromium's canvas emits a colour profile. It is not part of the
      // picture and is unnecessary for these tiny sRGB thumbnails.
      pos += size;
      continue;
    }
    if (marker === 224) {
      if (size !== 16 || bytes.toString('ascii',pos+2,pos+7) !== 'JFIF\0') invalid();
    } else if (marker === 219) quant = true;
    else if (marker === 196) huffman = true;
    else if (marker === 192) {
      if (frame || size < 11 || bytes[pos+2] !== 8) invalid();
      const side = bytes.readUInt16BE(pos+3);
      if (side < 40 || side > 128 || side !== bytes.readUInt16BE(pos+5)) invalid();
      frame = true;
    } else if (marker === 218) {
      if (!frame || !quant || !huffman || size < 8 || pos+size >= bytes.length-2) invalid();
      for (let i=pos+size;i<bytes.length-2;i++) {
        if (bytes[i] === 255 && bytes[++i] !== 0) invalid();
      }
      image.push(bytes.subarray(pos-2));
      return prefix + Buffer.concat(image).toString('base64');
    } else invalid();
    image.push(bytes.subarray(pos-2,pos+size));
    pos += size;
  }
  invalid();
}

module.exports = { identityKey, visitorUid, handleVisitor, avatarData };
