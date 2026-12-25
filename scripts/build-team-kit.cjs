'use strict';
const fs = require('node:fs');
const path = require('node:path');
const toolkit = require('../assets/team-studio.js');

function buildTeamKit(scope) {
  const root = path.resolve(__dirname, '..');
  const template = fs.readFileSync(path.join(root, 'teams.html'), 'utf8');
  const shell = template.match(/<!-- studio-start -->([\s\S]*?)<!-- studio-end -->/)?.[1];
  const files = [...toolkit.styles, ...toolkit.scripts];
  const sources = Object.fromEntries(files.map(file => [
    file, fs.readFileSync(path.join(root, 'assets', file), 'utf8')
  ]));
  return toolkit.standalone(shell, sources, null, scope);
}

if (require.main === module) {
  const argv = process.argv.slice(2);
  const output = argv.find(arg => !arg.startsWith('--'));
  if (!output || !/\.html$/i.test(output)) {
    console.error('请指定输出文件，例如 node scripts/build-team-kit.cjs ./teams-offline.html');
    process.exitCode = 1;
  } else {
    const target = path.resolve(output);
    let flag = 'wx', scope;
    // --replace may only refresh a previously generated blank kit. Never
    // replace a friend's roster export, an application source or a symlink.
    if (argv.includes('--replace') && fs.existsSync(target)) {
      if (!fs.lstatSync(target).isFile()) throw Error('请指定普通 HTML 文件。');
      const prev = fs.readFileSync(target, 'utf8');
      // Retain the blank kit's storage key across upgrades in the same browser.
      scope = prev.match(/<script id="studio-seed" type="application\/json">\{"scope":"([a-z0-9]{8,36})","data":null\}<\/script>/)?.[1];
      if (!prev.includes('<meta http-equiv="Content-Security-Policy"') || !scope) {
        throw Error('只可覆盖由此脚本生成的空白离线版，请换个文件名。');
      }
      flag = 'w';
    }
    const html = buildTeamKit(scope);
    try {
      fs.writeFileSync(target, html, { encoding:'utf8', flag });
      console.log('已生成 '+target+'（'+Math.ceil(Buffer.byteLength(html)/1024)+' KB）');
    } catch (err) {
      if (err && err.code === 'EEXIST') {
        console.error('文件已存在：'+target+'。如需更新空白离线版请加 --replace，或更换输出文件名。');
        process.exitCode = 1;
      } else {
        throw err;
      }
    }
  }
}

module.exports = { buildTeamKit };
