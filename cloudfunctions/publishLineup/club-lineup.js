'use strict';
const { resolveWorkspace, validateSnapshot } = require('./security');
const { slots, statuses } = require('./club-formations');

function ensure(condition, clubCode = 'INVALID_LINEUP') {
  if (!condition) throw Object.assign(new Error(clubCode), { clubCode });
}
const statusOf = player => Object.hasOwn(statuses,player.status) ? player.status : 'fit';
const fields = (obj,names) => Object.keys(obj).every(key=>names.includes(key));

function view(record,team) {
  const { formation, squadData } = record.snapshot;
  const pick = player => ({ num:Number(player.num), name:player.name, status:statusOf(player) });
  return { team, updatedAt:record.updatedAtText, formation,
    starters:squadData.starters.map(pick), bench:squadData.bench.map(pick) };
}

// Called inside the same transaction that verifies the caller and appends
// the private audit record. No caller-supplied document, profile or photo.
async function editLineup(tx,team,input,now) {
  const workspace = resolveWorkspace({ workspaceId:team });
  ensure(workspace.ok);
  const saving = input.op === 'saveLineup';
  // WeChat may attach extra transport fields to the root event. Validate
  // every business field inside the envelope and never merge the two.
  // Retain strict validation for flat requests from earlier clients.
  const wrapped = Object.hasOwn(input,'lineupData');
  const data = wrapped ? input.lineupData : input;
  const allowed = wrapped ? [] : ['team','op','userInfo'];
  const edits = ['formation','starters','bench','baseUpdatedAt','changes'];
  if (wrapped) ensure(!edits.some(key=>Object.hasOwn(input,key)));
  if (saving) allowed.push(...edits);
  ensure(data && typeof data === 'object' && !Array.isArray(data) && fields(data,allowed));
  const record = await tx.readLineup(workspace.docId);
  ensure(record && !validateSnapshot(record.snapshot,workspace) &&
    typeof record.updatedAtText === 'string' && Number.isFinite(Date.parse(record.updatedAtText)), 'LINEUP_UNAVAILABLE');
  if (!saving) return { lineup:view(record,team) };

  const { formation, starters, bench, changes, baseUpdatedAt } = data;
  ensure(baseUpdatedAt === record.updatedAtText, 'VERSION_CONFLICT');
  const { squadData } = record.snapshot;
  ensure(workspace.formations.includes(formation) && Array.isArray(starters) && Array.isArray(bench) &&
    starters.length === workspace.matchFormat && bench.length === squadData.bench.length);
  const all = squadData.starters.concat(squadData.bench);
  const byNumber = new Map(all.map(player=>[Number(player.num),player]));
  const requested = [...starters,...bench];
  ensure(new Set(requested).size === all.length && requested.every(num=>byNumber.has(num)));
  ensure(Array.isArray(changes) && changes.length <= all.length);
  const updates = new Map();
  for (const change of changes) {
    ensure(change && typeof change === 'object' && fields(change,['num','status']) &&
      byNumber.has(change.num) && !updates.has(change.num) &&
      typeof change.status === 'string' && Object.hasOwn(statuses,change.status));
    updates.set(change.num,change.status);
  }

  const switched = formation !== record.snapshot.formation;
  const moved = requested.filter((num,i)=>num !== Number(all[i].num));
  const changed = [...updates.keys()].filter(num=>updates.get(num)!==statusOf(byNumber.get(num)));
  if (!switched && !moved.length && !changed.length) return { lineup:view(record,team) };
  const draft = num => {
    const player = { ...byNumber.get(num) };
    if (updates.has(num) && updates.get(num)!==statusOf(player)) player.status = updates.get(num);
    return player;
  };
  const next = { starters:starters.map(draft), bench:bench.map(draft) };
  for (const [index,pos,role] of slots[formation]) {
    if (!switched && Number(squadData.starters[index].num) === starters[index]) continue;
    Object.assign(next.starters[index],{ pos, role });
  }
  const snapshot = { ...record.snapshot, formation, squadData:{ ...squadData,...next } };
  ensure(!validateSnapshot(snapshot,workspace));
  const updated = new Date(Math.max(Date.parse(now),Date.parse(record.updatedAtText)+1));
  const updatedAtText = updated.toISOString();
  await tx.saveLineup(workspace.docId,formation,next,updated);
  return { lineup:view({snapshot,updatedAtText},team),
    changes:{ baseUpdatedAt, updatedAt:updatedAtText, formation, moved, changed } };
}

module.exports = { editLineup };
