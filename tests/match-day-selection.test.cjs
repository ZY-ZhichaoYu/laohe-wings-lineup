'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../assets/lineup.js'), 'utf8');
function formSession(savedNumber) {
  const players = [{ num: '4', name: '徐多' }, { num: '20', name: '张子冲' }];
  // The browser selects the first option whenever the list is replaced.
  const select = () => ({
    value: '',
    set innerHTML(markup) { this.value = markup.match(/<option value="([^"]*)"/)?.[1] || ''; }
  });
  const page = {
    attendancePlayerSelect: select(), mvpTargetSelect: select(), attendanceSubmitBtn: {}, mvpSubmitBtn: {},
    getTeamPlayIdentity: () => ({ attendancePlayerNum: savedNumber }),
    getAttendancePlayers: () => players,
    getReviewablePlayers: () => [
      ...players.map(p => ({ ...p, reviewKey: 'player:' + p.num, reviewType: 'player' })),
      { name: '领队', num: '', reviewKey: 'staff:manager', reviewType: 'manager' }
    ],
    escapeHtml: String, escapeAttr: String,
    applyTeamPlayIdentityToInputs() {}, renderAttendanceSummary() {}, renderMvpSummary() {}
  };
  vm.createContext(page);
  for (const name of ['renderTeamPlayTool', 'findReviewablePlayer']) {
    const fn = source.match(new RegExp('^function ' + name + '\\([^]*?^\\}', 'm'));
    assert.ok(fn);
    vm.runInContext(fn[0], page);
  }
  page.renderTeamPlayTool();
  return page;
}

test('opening a new match form never selects a player or a numberless staff member by default', () => {
  const page = formSession('');
  assert.equal(page.attendancePlayerSelect.value, '');
  assert.equal(page.mvpTargetSelect.value, '');
  assert.equal(page.findReviewablePlayer(''), null);
  assert.equal(page.findReviewablePlayer('staff:manager').name, '领队');
});

test('refresh restores a valid attendance identity and rerenders retain an explicit vote choice', () => {
  const page = formSession('20');
  assert.equal(page.attendancePlayerSelect.value, '20');
  page.attendancePlayerSelect.value = '4';
  page.mvpTargetSelect.value = 'player:20';
  page.renderTeamPlayTool();
  assert.equal(page.attendancePlayerSelect.value, '4');
  assert.equal(page.mvpTargetSelect.value, 'player:20');
  assert.equal(formSession('999').attendancePlayerSelect.value, '');
});
