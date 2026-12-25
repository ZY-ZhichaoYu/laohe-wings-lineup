'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const digest = content => crypto.createHash('sha256').update(content).digest('hex');

function readSiteFiles(root) {
  const files = new Map();
  const pending = ['index.html', 'cloudbase-config.js', 'data/players.json'];
  const master = JSON.parse(fs.readFileSync(path.join(root, 'data/players.json'), 'utf8'));
  function addDataImages(value) {
    if (typeof value === 'string' && value.startsWith('assets/')) pending.push(value);
    else if (Array.isArray(value)) value.forEach(addDataImages);
    else if (value && typeof value === 'object') Object.values(value).forEach(addDataImages);
  }
  addDataImages(master);
  while (pending.length) {
    const relative = pending.pop().replace(/^\.\//, '').split(/[?#]/, 1)[0];
    const absolute = path.resolve(root, relative);
    if (!absolute.startsWith(root + path.sep) || relative.split(/[\\/]/).some(part => part.startsWith('.'))) throw new Error(`Unsafe public asset path: ${relative}`);
    if (files.has(relative)) continue;
    if (!fs.realpathSync(absolute).startsWith(fs.realpathSync(root) + path.sep)) throw new Error(`Asset escapes the project: ${relative}`);
    const content = fs.readFileSync(absolute);
    files.set(relative, content);
    if (relative.endsWith('.html')) {
      for (const match of content.toString('utf8').matchAll(/(?:src|href)=["']([^"'#]+)["']/g)) {
        if (/^(?:\.\/)?assets\//.test(match[1]) || match[1]==='./teams.html') pending.push(match[1]);
      }
    } else if (relative.endsWith('.css')) {
      for (const match of content.toString('utf8').matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/g)) {
        if (!/^(?:data:|https?:|\/\/|#)/i.test(match[1])) pending.push(path.posix.join(path.posix.dirname(relative), match[1]));
      }
    }
  }
  return files;
}

function addImagePreviews(root, files) {
  const originals = [...files.keys()].filter(file =>
    /^assets\/(players|legends|staff|alumni|special|cup26)\/[^/]+\.(png|jpe?g|webp)$/i.test(file));
  const sizes = Object.fromEntries(originals.map(file => [file, [320, 440]]));
  const banner = 'assets/stadium-night-banner.png';
  const shellCss = 'assets/app-shell.css';
  if (files.has(banner) && files.has(shellCss)) sizes[banner] = [1920, 720];
  if (!Object.keys(sizes).length) return;
  const python = process.platform === 'win32' ? 'python' : 'python3';
  const encoded = execFileSync(python, [path.join(__dirname, 'image-previews.py')], {
    cwd: root, input: JSON.stringify(sizes), encoding: 'utf8', maxBuffer: 32 * 1024 * 1024
  });
  const previews = {};
  for (const [original, base64] of Object.entries(JSON.parse(encoded))) {
    if (!base64) continue;
    const bytes = Buffer.from(base64, 'base64');
    if (bytes.length >= files.get(original).length) continue;
    const name = original.slice('assets/'.length);
    const preview = `assets/previews/${name}.${digest(bytes).slice(0, 12)}.webp`;
    files.set(preview, bytes);
    if (original === banner) {
      // Older browsers keep the original CSS background. Modern browsers fetch
      // only their chosen image-set candidate from the final computed style.
      const webp = JSON.stringify('./' + path.posix.relative('assets', preview));
      const png = JSON.stringify('./' + path.posix.basename(banner));
      const css = `\n.club-header { background-image: image-set(url(${webp}) type("image/webp"), url(${png}) type("image/png")); }\n`;
      files.set(shellCss, Buffer.concat([files.get(shellCss), Buffer.from(css)]));
    } else {
      previews[original] = preview;
    }
  }
  if (Object.keys(previews).length) {
    const bundle = 'assets/players-data.js';
    files.set(bundle, Buffer.concat([files.get(bundle), Buffer.from(`window.LAOHE_PORTRAIT_PREVIEWS = ${JSON.stringify(previews)};\n`)]));
  }
}

function buildSite(root = path.resolve(__dirname, '..'), options = {}) {
  root = path.resolve(root);
  const files = readSiteFiles(root);
  addImagePreviews(root, files);
  const out = path.resolve(root, 'dist');
  if (path.dirname(out) !== root || path.basename(out) !== 'dist' || (fs.existsSync(out) && fs.lstatSync(out).isSymbolicLink())) throw new Error('Refusing to replace an unexpected build directory');
  for (const filename of ['index.html','teams.html']) {
    if (!files.has(filename)) continue;
    let html = files.get(filename).toString('utf8');
    // Direct branch hosting needs portable artwork. The built site already has
    // native WebPs and its own content-hashed preview map.
    html = html.replace(/^<script src="\.\/media\/[^"]+" data-source-only><\/script>\r?\n/gm, '')
      .replace(/(\.\/assets\/[^"']+\.(?:js|css))\?source=\d+(["'])/g, '$1$2');
    html = html.replace(/((?:src|href)=["'])(\.\/(?:assets\/[^"']+\.(?:js|css)|cloudbase-config\.js))(["'])/g,
      (match, before, url, after) => `${before}${url}?v=${digest(files.get(url.slice(2))).slice(0, 12)}${after}`);
    files.set(filename, Buffer.from(html));
  }
  let sourceCommit = options.sourceCommit || null;
  if (!sourceCommit) {
    try { sourceCommit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); }
    catch { /* Source archives can build without .git metadata. */ }
  }
  const manifest = {
    schemaVersion: 1, sourceCommit, builtAt: new Date().toISOString(),
    files: [...files.entries()].sort(([a], [b]) => a.localeCompare(b, 'en')).map(([file, content]) => ({ path: file, bytes: content.length, sha256: digest(content) }))
  };
  // Stage into a sibling temporary folder before swapping dist/ so an interruption never leaves a partial build.
  const stage = path.resolve(root, 'dist.tmp-' + process.pid);
  const backup = path.resolve(root, 'dist.old-' + process.pid);
  fs.rmSync(stage, { recursive: true, force: true });
  fs.rmSync(backup, { recursive: true, force: true });
  fs.mkdirSync(stage, { recursive: true });
  try {
    for (const [relative, content] of files) {
      const target = path.join(stage, relative);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, content);
    }
    fs.writeFileSync(path.join(stage, 'release.json'), JSON.stringify(manifest, null, 2) + '\n');
    const hadOut = fs.existsSync(out);
    if (hadOut) fs.renameSync(out, backup);
    try {
      fs.renameSync(stage, out);
    } catch (swapErr) {
      if (hadOut && !fs.existsSync(out) && fs.existsSync(backup)) fs.renameSync(backup, out);
      throw swapErr;
    }
    fs.rmSync(backup, { recursive: true, force: true });
  } catch (err) {
    fs.rmSync(stage, { recursive: true, force: true });
    throw err;
  }
  return manifest;
}
if (require.main === module) {
  require('./prepare-cup.cjs');
  require('./build-player-data.cjs');
  const manifest = buildSite();
  const total = manifest.files.reduce((sum, file) => sum + file.bytes, 0);
  console.log(`Static deployment files: dist/ (${manifest.files.length} files, ${(total / 1024 / 1024).toFixed(1)} MiB). Deploy publishLineup separately.`);
}
module.exports = { buildSite, readSiteFiles };
