'use strict';
const crypto = require('node:crypto');
const { seasons } = require('./club-roster');
const { clubStore, accountUid } = require('./club-store');
const { identityKey, avatarData } = require('./club-identity');
const { isOwnCloudFileId } = require('./security');
const { editLineup } = require('./club-lineup');
const { getTrial, editTrial } = require('./club-trial');

const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const codePattern = /^LH-[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/;
const idPattern = /^m_[a-f0-9]{28}$/;
const hash = input => crypto.createHash('sha256').update(input).digest('hex').slice(0,28);
const publicKey = code => 'p_' + code;
const makeCode = () => 'LH-' + Array.from(crypto.randomBytes(6), i => alphabet[i % alphabet.length]).join('');
const randomId = () => crypto.randomBytes(14).toString('hex');
const fail = clubCode => { throw Object.assign(new Error(clubCode), { clubCode }); };
const check = (condition, code = 'INVALID') => { if (!condition) fail(code); };
const validCode = value => typeof value === 'string' && codePattern.test(value);
const oneLine = value => typeof value === 'string' ? value.normalize('NFKC').trim() : '';

function nickname(value) {
  const name = oneLine(value);
  check(/^[\p{L}\p{M}\p{N}\p{Extended_Pictographic}·_. -]{1,18}$/u.test(name) && /[\p{L}\p{N}]/u.test(name) &&
    !/认证|認證|管理[员員]|官方|队长|隊長|管理员|系统|系統|admin|moderator|LH[\s._-]*[a-z0-9]{6}|微信登录|微信登錄|✅|✔|☑/i.test(name) &&
    !/\d{7}/.test(name), 'NICKNAME');
  return name;
}

function bodyText(value, required) {
  check(value === undefined || typeof value === 'string');
  const text = (value || '').trim().replace(/\r\n?/g, '\n');
  check((!required || text) && text.length <= 360 &&
    !/[\u0000-\u0008\u000b-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(text), 'TEXT');
  return text;
}

function photos(value, scope) {
  if (value === undefined) return [];
  check(Array.isArray(value) && value.length <= 6 && (!value.length || scope === 'public'), 'PHOTO');
  for (const id of value) {
    check(isOwnCloudFileId(id) && id.length < 300 &&
      /^cloud:\/\/[a-z0-9.-]+\/uploads\/reviews\/club-[a-f0-9]{24}-image\d?-\d{13}\.(png|jpg|jpeg|webp|gif)$/i.test(id), 'PHOTO');
  }
  return [...new Set(value)];
}
function participant(team, person) {
  const member = seasons[team]?.members.find(m => m.person === person);
  check(member, 'TARGET');
  return { team, person, name:member.name, num:member.num, role:member.role };
}
function badge(person) {
  if (!person) return null;
  return { team:person.team, name:person.name, num:person.num, role:person.role };
}
function byline(profile) {
  return { code:profile.code, nickname:profile.nickname, source:profile.source || 'account', badge:badge(profile.badge) };
}
async function withAvatar(store, profile) {
  return { ...byline(profile), avatar:profile.hasAvatar ? (await store.get('v_'+profile.code))?.uri || '' : '' };
}
async function portraits(store, items) {
  const codes = Array.from(new Set([
    ...items.map(item=>item.author.code),
    ...items.flatMap(item=>item.replies.map(reply=>reply.author.code))
  ])).slice(0,20);
  if (store.avatars) return store.avatars(codes);
  return Object.fromEntries((await Promise.all(codes.map(code=>store.get('v_'+code))))
    .filter(row=>row?.uri).map(row=>[row.code,row.uri]));
}
function display(item, me) {
  return {
    id:item.id, author:byline(item.author), text:item.text, photos:item.photos || [],
    created:item.created, edited:item.edited || null, mine:me?.code === item.author.code
  };
}
function topic(item, me) {
  return {
    ...display(item, me), scope:item.scope, target:item.target ? badge(item.target) : null,
    rating:item.rating || 0, replies:item.replies.filter(r => !r.removed).map(r => display(r, me))
  };
}
async function actor(store, key) {
  if (!key) return null;
  const link = await store.get(key);
  if (!link) return null;
  check(validCode(link.code), 'UNAVAILABLE');
  const profile = await store.get(publicKey(link.code));
  check(profile && profile.code === link.code, 'UNAVAILABLE');
  return profile;
}
function privileges(config, team, me) {
  const signed = !!me && me.source !== 'guest';
  const captains = config?.captains?.[team];
  const captain = signed && Array.isArray(captains) && captains.includes(me.code);
  const systemAdmin = me?.source === 'wechat' && Array.isArray(config?.systemAdmins) &&
    config.systemAdmins.includes(me.code);
  const member = signed && me.badge?.team === team;
  // Managing the service does not confer access to another team's discussion.
  return { captain, systemAdmin, teamReader:captain || member, canTrial:member,
    canReviewMembers:captain || systemAdmin, canEditLineup:systemAdmin || member };
}
function authorize(scope, rights) {
  check(scope === 'public' || scope === 'team');
  if (scope === 'team') check(rights.teamReader, 'MEMBERS_ONLY');
}
function moderationQueue(key, team) { return key + '_' + team; }
async function queue(tx, key, team) {
  return (await tx.get(moderationQueue(key,team)))?.items || [];
}
async function saveQueue(tx, key, team, items) {
  check(items.length <= 160, 'QUEUE_FULL');
  await tx.set(moderationQueue(key,team), { items });
}
function audit(tx, me, op, subject, team, now) {
  return tx.set('a_'+randomId(), { by:me.code, op, subject, team, at:now });
}
async function saveProfile(tx, key, source, me, input, now) {
  const name = nickname(input.nickname);
  const avatar = input.avatar === undefined ? undefined : avatarData(input.avatar);
  if (!me) {
    let code;
    for (let i=0;i<6;i++) {
      code = makeCode();
      if (!await tx.get(publicKey(code))) break;
      code = null;
    }
    check(code, 'RETRY');
    me = { code, source, created:now, badge:null, claim:null };
    await tx.set(key, { code });
  }
  if (avatar !== undefined) {
    me.hasAvatar = Boolean(avatar);
    await tx.set('v_'+me.code,{code:me.code,uri:avatar});
  }
  me.nickname = name;
  await tx.set(publicKey(me.code), me);
  return { me:byline(me) };
}

// The first administrator has no second approver. A cloud operator can
// pre-verify a single exact roster entry for that WeChat profile. The user
// still initiates a claim. No client operation can create these approvals.
async function useOperatorApproval(tx, config, me, team, player, now) {
  const matches = row => row?.code === me.code && row.team === team && row.person === player.person;
  const allowed = config.operatorApprovals.some(row => matches(row) && row.name === player.name &&
    row.num === player.num && typeof row.expires === 'string' && Date.parse(row.expires) > Date.parse(now));
  if (!allowed) return false;
  await tx.set('settings',{ ...config, operatorApprovals:config.operatorApprovals.filter(row=>!matches(row)) });
  await tx.set('player_'+player.person,{ code:me.code });
  me.badge = player;
  me.claim = null;
  await audit(tx,me,'operatorVerified',{ code:me.code, person:player.person },team,now);
  return true;
}

async function membership(tx, me, input, team, rights, now, config) {
  const { op } = input;
  if (op === 'claim' || op === 'cancelClaim') {
    const requests = await queue(tx, 'claims',team);
    const rest = requests.filter(r => r.code !== me.code);
    if (op === 'claim') {
      check(!me.badge && !me.claim, 'ALREADY_CLAIMED');
      const player = participant(team,input.person);
      check(!(await tx.get('player_'+player.person))?.code, 'OCCUPIED');
      if (!rights.systemAdmin || !Array.isArray(config.operatorApprovals) || !await useOperatorApproval(tx,config,me,team,player,now)) {
        me.claim = { player, id:randomId(), created:now };
        rest.push({ ...me.claim, code:me.code, nickname:me.nickname });
      }
    } else {
      check(me.claim?.player.team === team, 'NO_CLAIM');
      me.claim = null;
    }
    await saveQueue(tx, 'claims',team,rest);
    await tx.set(publicKey(me.code),me);
    return { pending:me.claim?.player || null };
  }
  check(rights.canReviewMembers, 'FORBIDDEN');
  check(validCode(input.code) && input.code !== me.code, 'FORBIDDEN');
  const owner = await tx.get(publicKey(input.code));
  check(owner && owner.code === input.code, 'MISSING');
  if (op === 'revoke') {
    check(owner.badge?.team === team, 'FORBIDDEN');
    const key = 'player_'+owner.badge.person;
    check((await tx.get(key))?.code === owner.code, 'NO_CLAIM');
    await tx.set(key, { code:null });
    await audit(tx,me,op,{ code:owner.code, person:owner.badge.person },team,now);
    owner.badge = null;
  } else {
    check(['approve','reject'].includes(op));
    const claim = owner.claim;
    check(claim && claim.id === input.request && claim.player.team === team && !owner.badge,'NO_CLAIM');
    const requests = await queue(tx,'claims',team);
    check(requests.some(r => r.id === claim.id && r.code === owner.code),'NO_CLAIM');
    if (op === 'approve') {
      const player = participant(team,claim.player.person);
      const key = 'player_'+player.person;
      check(!(await tx.get(key))?.code, 'OCCUPIED');
      await tx.set(key,{ code:owner.code });
      owner.badge = player;
    }
    await saveQueue(tx,'claims',team,requests.filter(r => r.id !== claim.id));
    await audit(tx,me,op,{ code:owner.code, person:claim.player.person },team,now);
    owner.claim = null;
  }
  await tx.set(publicKey(owner.code),owner);
  return {};
}

async function discussion(tx, me, input, team, rights, now) {
  const { op, scope } = input;
  authorize(scope,rights);
  const lane = [seasons[team].match,team,scope].join('|');
  let thread;
  if (op === 'post') {
    const target = input.person ? participant(team,input.person) : null;
    const rating = input.rating ?? 0;
    check(Number.isInteger(rating) && rating >= 0 && rating <= 5 && (target ? rating > 0 : rating === 0), 'RATING');
    check(typeof input.nonce === 'string' && /^[a-f0-9]{24,36}$/.test(input.nonce));
    const match = seasons[team].match;
    // A rating belongs to this match, account and player across both audiences.
    const id = 'm_' + hash(target ? ['score',match,me.code,target.person].join('|')
      : ['post',lane,me.code,input.nonce].join('|'));
    const old = await tx.get(id);
    if (old && !old.removed) {
      check(old.author.code === me.code && old.nonce === input.nonce && old.feed === lane,'ALREADY_RATED');
      return { item:topic(old,me) };
    }
    check(!old?.moderated,'HIDDEN');
    const files = photos(input.photos,scope);
    thread = { id, match, team, feed:lane, scope, target, rating, nonce:input.nonce,
      text:bodyText(input.text,!target && !files.length), photos:files, author:byline(me),
      created:now, replies:[] };
  } else {
    check(typeof input.id === 'string' && idPattern.test(input.id));
    thread = await tx.get(input.id);
    check(thread && !thread.removed && thread.team === team && thread.feed === lane && thread.scope === scope,'MISSING');
    if (op === 'reply') {
      check(typeof input.nonce === 'string' && /^[a-f0-9]{24,36}$/.test(input.nonce));
      const id = 'r_'+hash([thread.id,me.code,input.nonce].join('|'));
      if (thread.replies.some(r => r.id === id)) return { item:topic(thread,me) };
      check(thread.replies.length<80,'REPLY_LIMIT');
      const files = photos(input.photos,scope);
      thread.replies.push({ id, text:bodyText(input.text,!files.length), photos:files, author:byline(me), created:now });
    } else {
      const chosen = input.reply ? thread.replies.find(r => r.id === input.reply) : thread;
      check(chosen && !chosen.removed,'MISSING');
      if (op === 'report') {
        check(chosen.author.code !== me.code, 'OWN_POST');
        const items = await queue(tx,'reports',team);
        if (!items.some(r => r.item === chosen.id)) {
          items.push({ id:thread.id, item:chosen.id, scope, created:now, reporter:me.code,
            reply:chosen === thread ? null : chosen.id, author:byline(chosen.author), text:chosen.text,
            photos:chosen.photos || [] });
          await saveQueue(tx,'reports',team,items);
        }
        return {};
      }
      if (op === 'edit') {
        check(chosen.author.code === me.code,'FORBIDDEN');
        if (chosen === thread && thread.rating) {
          check(Number.isInteger(input.rating) && input.rating >= 1 && input.rating <= 5, 'RATING');
          thread.rating = input.rating;
        }
        chosen.text = bodyText(input.text,!chosen.rating && !chosen.photos?.length);
        chosen.edited = now;
      } else {
        check(op === 'remove' || op === 'dismiss');
        const moderator = chosen.author.code !== me.code || op === 'dismiss';
        if (moderator) check(rights.captain,'FORBIDDEN');
        const items = await queue(tx,'reports',team);
        await saveQueue(tx,'reports',team,items.filter(r =>
          !(r.item === chosen.id || (op === 'remove' && chosen === thread && r.id === thread.id))));
        await audit(tx,me,op,{ id:thread.id, item:chosen.id, author:chosen.author.code },team,now);
        if (op === 'dismiss') return {};
        chosen.removed = now;
        chosen.moderated = moderator;
        if (chosen === thread) thread.feed = '';
      }
    }
  }
  thread.sort = now+'_'+thread.id;
  await tx.set(thread.id,thread);
  return { item:thread.removed ? null : topic(thread,me) };
}

async function runClub(store, uid, input, source = 'account') {
  const { op, team } = input;
  check(['account','guest','wechat'].includes(source));
  const key = uid ? identityKey(uid,source) : '';
  check(typeof team === 'string' && Object.hasOwn(seasons,team));
  check(!['author','nicknameAtPost','userId','uid','role','badge','reviewerNum','editToken','shortId','isAdmin','created',
    'source','openid','openId','unionid','appid','provider','isMember','isCaptain','captain','systemAdmin','systemAdmins',
    'operatorApprovals','canManage','canReviewMembers','canEditLineup','canTrial','teamReader'].some(k => Object.hasOwn(input,k)));
  if (op === 'getTrial') return getTrial(store,team);
  if (!uid) check(['hello','profile','feed'].includes(op), 'LOGIN_REQUIRED');
  if (source === 'guest') {
    check(['hello','profile','feed','saveProfile','post','reply','edit','remove','report'].includes(op),'ACCOUNT_REQUIRED');
    check(!input.photos?.length,'PHOTO');
  }
  if (['hello','profile','feed','pending'].includes(op)) {
    const config = await store.get('settings');
    const me = await actor(store, key);
    const rights = privileges(config,team,me);
    if (op === 'hello') {
      return {
        signedIn:!!uid && source !== 'guest', visitor:source === 'guest', me:me ? await withAvatar(store,me) : null,
        pending:me?.claim?.player || null,
        ...rights, paused:config?.paused === true, label:seasons[team].label,
        members:seasons[team].members
      };
    }
    if (op === 'profile') {
      check(validCode(input.code));
      const person = await store.get(publicKey(input.code));
      check(person && person.code === input.code, 'MISSING');
      return { profile:await withAvatar(store,person) };
    }
    if (op === 'pending') {
      check(rights.canReviewMembers,'FORBIDDEN');
      // Report handling is a separate captain responsibility. Membership
      // reviewers never receive a copy, even for an otherwise public post.
      const reports = rights.captain ? await queue(store,'reports',team) : [];
      return { claims:await queue(store,'claims',team), reports };
    }
    authorize(input.scope,rights);
    const before = input.before || '';
    check(typeof before === 'string' && (!before || /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z_m_[a-f0-9]{28}$/.test(before)));
    const feed = [seasons[team].match,team,input.scope].join('|');
    const rows = await store.list(feed,before,11);
    check(rows.every(row => row.feed === feed && row.team === team && row.scope === input.scope && !row.removed),'UNAVAILABLE');
    const items = rows.slice(0,10).map(row => topic(row,me));
    return { items, avatars:await portraits(store,items), before:rows.length>10 ? rows[9].sort : '' };
  }
  check(['saveProfile','claim','cancelClaim','approve','reject','revoke','post','reply','edit','remove','report','dismiss',
    'lineupForEdit','saveLineup','trialForEdit','saveTrial'].includes(op));
  return store.atomic(async tx => {
    const config = await tx.get('settings');
    check(config?.paused !== true,'PAUSED');
    const me = await actor(tx,key);
    const now = new Date().toISOString();
    if (source === 'guest') {
      const record = 'limit_'+key.slice(2);
      const previous = await tx.get(record);
      const active = previous && Date.parse(now)-Date.parse(previous.start)<60000;
      const count = active ? previous.count+1 : 1;
      check(count <= 12,'SLOW_DOWN');
      await tx.set(record,{ start:active?previous.start:now,count });
    }
    if (op === 'saveProfile') return saveProfile(tx,key,source,me,input,now);
    check(me,'NEED_NICKNAME');
    const rights = privileges(config,team,me);
    if (['claim','cancelClaim','approve','reject','revoke'].includes(op)) return membership(tx,me,input,team,rights,now,config);
    if (op === 'trialForEdit' || op === 'saveTrial') {
      check(rights.canTrial,'MEMBERS_ONLY');
      const { changes, ...view } = await editTrial(tx,team,input,now);
      if (changes) await audit(tx,me,op,changes,team,now);
      return { ...view, editor:me.code };
    }
    if (op === 'lineupForEdit' || op === 'saveLineup') {
      check(rights.canEditLineup,'FORBIDDEN');
      const { lineup, changes } = await editLineup(tx,team,input,now);
      if (changes) await audit(tx,me,op,changes,team,now);
      return { lineup, editor:me.code };
    }
    return discussion(tx,me,input,team,rights,now);
  });
}

async function handleClub({ app, context, input, publicOnly, store }) {
  try {
    const uid = publicOnly ? '' : await accountUid(app,context);
    if (!publicOnly && !uid) return { ok:false, code:'LOGIN_REQUIRED' };
    const result = await runClub(store || clubStore(app.database()),uid,input);
    return { ok:true, ...result };
  } catch (error) {
    return { ok:false, code:error.clubCode || 'UNAVAILABLE' };
  }
}

module.exports = { handleClub, runClub };
