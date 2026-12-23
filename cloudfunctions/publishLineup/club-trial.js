'use strict';
const { createHash } = require('node:crypto');
const { resolveWorkspace, validateSnapshot } = require('./security');
const { seasons } = require('./club-roster');

// Exactly one shared proposal per competition and team. This collection is
// private. Public readers only receive the projection built by display().
const keyFor = team => 'trial_' + seasons[team].match + '_' + team;
const edits = ['formation','starters','bench','baseUpdatedAt','baseTrialAt'];
function ensure(condition, clubCode = 'INVALID_LINEUP') {
  if (!condition) throw Object.assign(new Error(clubCode), { clubCode });
}

async function rosterOf(store,team) {
  const workspace = resolveWorkspace({workspaceId:team});
  ensure(workspace.ok);
  const record = await store.readLineup(workspace.docId);
  ensure(record && !validateSnapshot(record.snapshot,workspace) &&
    typeof record.updatedAtText === 'string' && Number.isFinite(Date.parse(record.updatedAtText)), 'LINEUP_UNAVAILABLE');
  const { formation, squadData:{starters,bench} } = record.snapshot;
  const byNum = new Map(starters.concat(bench).map(p=>[Number(p.num),p.name]));
  // Status, photos and official selection may change independently. Never
  // assign a draft position to someone who has inherited a shirt number.
  const rosterKey = createHash('sha256').update(JSON.stringify([...byNum].sort((a,b)=>a[0]-b[0]))).digest('hex');
  const number = p=>Number(p.num);
  const current = { formation, updatedAt:record.updatedAtText, starters:starters.map(number), bench:bench.map(number) };
  return { team, workspace, byNum, rosterKey, current };
}

function validOrder({workspace,byNum},order) {
  const { formation, starters, bench } = order;
  if (!workspace.formations.includes(formation) || !Array.isArray(starters) || !Array.isArray(bench) ||
      starters.length !== workspace.matchFormat || starters.length+bench.length !== byNum.size) return false;
  const all = starters.concat(bench);
  return new Set(all).size === byNum.size && all.every(num=>byNum.has(num));
}

function display({team,byNum},order) {
  const player = num=>({num,name:byNum.get(num)});
  return { team, formation:order.formation, updatedAt:order.updatedAt,
    starters:order.starters.map(player), bench:order.bench.map(player) };
}

function visible(roster,row) {
  if (!row || row.rosterKey !== roster.rosterKey) return null;
  const { team } = roster;
  ensure(row.team === team && row.match === seasons[team].match && validOrder(roster,row) &&
    typeof row.updatedAt === 'string' && Number.isFinite(Date.parse(row.updatedAt)) &&
    new Date(row.updatedAt).toISOString() === row.updatedAt, 'LINEUP_UNAVAILABLE');
  return display(roster,row);
}

async function getTrial(store,team) {
  const row = await store.get(keyFor(team));
  if (!row) return { trial:null };
  return { trial:visible(await rosterOf(store,team),row) };
}

// The caller rechecks membership and writes the audit entry in this same
// transaction. There is no route from this operation to saveLineup().
async function editTrial(tx,team,input,now) {
  const saving = input.op === 'saveTrial';
  const data = Object.hasOwn(input,'trialData') ? input.trialData : {};
  ensure(data && typeof data === 'object' && !Array.isArray(data) &&
    ![...edits,'lineupData','changes','status','text','note'].some(k=>Object.hasOwn(input,k)));
  ensure(saving ? Object.keys(data).length === edits.length && edits.every(k=>Object.hasOwn(data,k))
                : Object.keys(data).length === 0);
  const roster = await rosterOf(tx,team);
  const key = keyFor(team);
  const row = await tx.get(key);
  const trial = visible(roster,row);
  if (!saving) return { trial, lineup:display(roster,roster.current) };

  const { formation, starters, bench, baseUpdatedAt, baseTrialAt } = data;
  ensure(baseUpdatedAt === roster.current.updatedAt && baseTrialAt === (trial?.updatedAt || ''),'VERSION_CONFLICT');
  ensure(validOrder(roster,data));
  if (trial && row.formation === formation && row.starters.every((n,i)=>n===starters[i]) &&
      row.bench.every((n,i)=>n===bench[i])) return { trial };

  const updatedAt = new Date(Math.max(Date.parse(now), (Date.parse(row?.updatedAt) || 0)+1)).toISOString();
  const next = { team, match:seasons[team].match, rosterKey:roster.rosterKey, updatedAt, formation, starters, bench };
  await tx.set(key,next);
  return { trial:display(roster,next), changes:{ baseUpdatedAt,baseTrialAt,updatedAt,formation } };
}

module.exports = { getTrial, editTrial };
