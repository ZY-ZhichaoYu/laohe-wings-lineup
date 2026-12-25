'use strict';

// Private profiles, reviews and audit records stay in an ADMINONLY collection.
// Only the separate transaction methods below touch an existing public lineup.
function clubStore(db, collection = 'laohe_club_v1') {
  const access = source => {
    const ref = id => source.collection(collection).doc(id);
    return {
      async get(id) {
        const result = await ref(id).get();
        const record = Array.isArray(result.data) ? result.data[0] : result.data;
        if (!record) return null;
        const { _id, _openid, ...data } = record;
        return data;
      },
      async set(id, data) { await ref(id).set(data); },
      async readLineup(docId) {
        const result = await source.collection('lineups').doc(docId).get();
        const row = Array.isArray(result.data) ? result.data[0] : result.data;
        if (!row?.snapshot) return null;
        const { workspaceId,matchFormat,formation,squadData } = row.snapshot;
        return { updatedAtText:row.updatedAtText, snapshot:{workspaceId,matchFormat,formation,squadData} };
      },
      async saveLineup(docId, formation, squad, updated) {
        const result = await source.collection('lineups').doc(docId).update({
          'snapshot.formation':formation,
          'snapshot.squadData.starters':squad.starters,
          'snapshot.squadData.bench':squad.bench,
          updatedAt:updated, updatedAtText:updated.toISOString(),
          updatedBy:'team-member', clientUpdatedAt:''
        });
        if (result?.updated === 0) throw new Error('lineup unavailable');
      }
    };
  };
  return {
    ...access(db),
    async avatars(codes) {
      if (!codes.length) return {};
      const result = await db.collection(collection)
        .where({ _id:db.command.in(codes.map(code=>'v_'+code)) })
        .limit(codes.length).get();
      if (!Array.isArray(result && result.data)) return {};
      return Object.fromEntries(result.data.filter(r => r && r.uri && codes.includes(r.code)).map(r=>[r.code,r.uri]));
    },
    async list(feed, before, count) {
      const filter = { feed };
      if (before) filter.sort = db.command.lt(before);
      const result = await db.collection(collection).where(filter)
        .orderBy('sort','desc').limit(count).get();
      if (!Array.isArray(result.data)) throw new Error('feed unavailable');
      return result.data;
    },
    async atomic(task) {
      for (let attempt=0; attempt<3; attempt++) {
        let tx = null;
        try {
          tx = await db.startTransaction();
          const result = await task(access(tx));
          await tx.commit();
          return result;
        } catch (error) {
          if (tx) {
            try { await tx.rollback(); } catch { /* already finished */ }
          }
          if (error.clubCode || attempt === 2) throw error;
        }
      }
    }
  };
}

// CloudBase also serves a public HTTP gateway on this function. An event,
// headers, device id, edit password and process-global variables are never
// credentials. Read the native, request-scoped Web SDK invocation only.
async function accountUid(app, context) {
  let env;
  try {
    env = typeof context?.environment === 'string'
      ? JSON.parse(context.environment) : context?.environment;
  } catch { return ''; }
  const uid = env?.TCB_UUID;
  if (typeof uid !== 'string' || !uid || uid.length > 128 ||
      !env.TCB_CONTEXT_KEYS || !env.TCB_SOURCE || env.LOGINTYPE !== 'OAuth' ||
      ![false, 'false', '0', 0].includes(env.TCB_ISANONYMOUS_USER)) return '';
  const { userInfo } = await app.auth().getEndUserInfo(uid);
  if (userInfo?.uid !== uid || !userInfo.username || !userInfo.hasPassword) return '';
  return uid;
}

module.exports = { clubStore, accountUid };
