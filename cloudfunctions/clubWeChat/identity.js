'use strict';
const { runClub } = require('./shared/club');

function caller(context, native, allowed) {
  let current;
  try {
    const env = context?.environment;
    current = typeof env === 'string' ? JSON.parse(env) : env;
  } catch { return ''; }
  // getWXContext uses process state on some SDK versions. Fail closed if
  // instance reuse mixes data or the invocation lacks WeChat credentials.
  if (!/^wx[a-f0-9]{16}$/.test(allowed || '') || native?.APPID !== allowed ||
      !/^[A-Za-z0-9_-]{12,128}$/.test(native?.OPENID || '') ||
      current?.WX_OPENID !== native.OPENID || current?.WX_APPID !== allowed) return '';
  return native.OPENID;
}

async function handle({ event, context, appid, getWXContext, checkText, getStore }) {
  try {
    if (!appid) return { ok:false, code:'SETUP_REQUIRED' };
    if (!event || typeof event!=='object' || Array.isArray(event) || event.httpMethod ||
        event.requestContext || event.headers || event.body) return { ok:false, code:'LOGIN_REQUIRED' };
    const openid = caller(context,getWXContext(),appid);
    if (!openid) return { ok:false, code:'LOGIN_REQUIRED' };
    const profile = event.op === 'saveProfile';
    if (event.photos !== undefined && (!Array.isArray(event.photos) || event.photos.length)) {
      return { ok:false, code:'PHOTO' };
    }
    if (profile || ['post','reply','edit'].includes(event.op)) {
      const content = (profile ? event.nickname : event.text) ?? '';
      if (typeof content !== 'string' || content.length > (profile ? 36 : 360)) {
        return { ok:false, code:profile?'NICKNAME':'TEXT' };
      }
      const normalized = profile ? content.normalize('NFKC').trim() : content.trim();
      if (normalized) {
        const checked = await checkText({ openid, content:normalized, scene:profile?1:2, version:2 });
        if (!checked || (checked.errCode ?? checked.errcode ?? 0) !== 0 ||
            checked.result?.suggest !== 'pass') return { ok:false, code:'CONTENT' };
      }
    }
    const result = await runClub(getStore(),appid+'|'+openid,event,'wechat');
    return { ok:true, ...result };
  } catch (error) {
    return { ok:false, code:error.clubCode || 'UNAVAILABLE' };
  }
}

module.exports = { caller, handle };
