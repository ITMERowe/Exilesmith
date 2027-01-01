// Is there a newer release on GitHub? An installed copy can download the installer and run it; a portable one gets the page.
'use strict';
const fs = require('fs'), { createHash } = require('crypto');
const LATEST = 'https://api.github.com/repos/ITMERowe/Exilesmith/releases/latest';
const FILES = 'https://github.com/ITMERowe/Exilesmith/releases/download/';

// the release's installer, only if it comes from this repository and GitHub gave its checksum
function installer(release) {
  const a = (release.assets || []).find((x) => x.name === 'Exilesmith-Setup.exe');
  return a && String(a.browser_download_url).startsWith(FILES) && /^sha256:[0-9a-f]{64}$/.test(a.digest) ? { url: a.browser_download_url, digest: a.digest, size: a.size } : null;
}

// writes the file to `dest`, reporting 0..1; a file that does not match its checksum is deleted
async function download(file, dest, progress = () => {}, stop = new AbortController().signal) {
  const r = await fetch(file.url, { headers: { 'User-Agent': 'Exilesmith' }, signal: AbortSignal.any([stop, AbortSignal.timeout(20 * 60000)]) });
  if (!r.ok) throw new Error(`GitHub answered ${r.status}`);
  const hash = createHash('sha256'), out = fs.openSync(dest, 'w');
  let got = 0;
  try {
    for await (const chunk of r.body) { hash.update(chunk); fs.writeSync(out, chunk); got += chunk.length; progress(file.size ? got / file.size : 0); }
  } finally { fs.closeSync(out); }
  if (`sha256:${hash.digest('hex')}` !== file.digest) { fs.unlinkSync(dest); throw new Error('The download did not match its checksum.'); }
}

// "v0.10.0" is newer than "0.9.1": compared number by number, not as text
function newer(tag, current) {
  const n = (v) => String(v).replace(/^v/i, '').split('.').map((x) => parseInt(x, 10) || 0);
  const a = n(tag), b = n(current);
  for (let i = 0; i < 3; i++) if ((a[i] || 0) !== (b[i] || 0)) return (a[i] || 0) > (b[i] || 0);
  return false;
}

// A hotfix keeps its version: raise "hotfix" in package.json, rebuild, replace the files and end the release title with "hotfix N"
function isUpdate(release, current, hotfix = 0) {
  if (newer(release.tag_name, current)) return release.tag_name.replace(/^v/i, '');
  const n = Number((String(release.name).match(/hotfix (\d+)$/i) || [])[1] || 0);
  return !newer(current, release.tag_name) && n > hotfix ? `${current} hotfix ${n}` : null;
}

// { version, url } when there is one; null when up to date; undefined when offline or GitHub says no
async function findUpdate(current, hotfix) {
  try {
    const r = await fetch(LATEST, { headers: { 'User-Agent': 'Exilesmith', Accept: 'application/vnd.github+json' }, signal: AbortSignal.timeout(8000) });
    if (!r.ok) return undefined;
    const j = await r.json();
    const version = isUpdate(j, current, hotfix);
    return version && /^https:\/\/github\.com\//.test(j.html_url) ? { version, url: j.html_url, setup: installer(j) } : null;
  } catch (_) { return undefined; }
}

module.exports = { findUpdate, newer, download };

if (require.main === module) {
  const assert = require('assert');
  assert(newer('v0.10.0', '0.9.1') && newer('v0.1.1', '0.1.0') && !newer('v0.1.0', '0.1.0') && !newer('v0.1.0', '0.2.0'));
  const r = { tag_name: 'v0.1.2', name: 'Exilesmith 0.1.2 hotfix 1' };
  assert(isUpdate(r, '0.1.2') === '0.1.2 hotfix 1' && !isUpdate(r, '0.1.2', 1) && !isUpdate(r, '0.1.3') && isUpdate(r, '0.1.1') === '0.1.2');
  // a download is kept only when it matches GitHub's checksum
  const dest = require('path').join(require('os').tmpdir(), `update-test-${process.pid}`), digest = 'sha256:' + createHash('sha256').update('good').digest('hex');
  const get = (body) => { global.fetch = async () => new Response(body); return download({ url: 'x', digest, size: 4 }, dest); };
  get('good').then(() => { assert.strictEqual(fs.readFileSync(dest, 'utf8'), 'good'); return assert.rejects(get('evil'), /checksum/); })
    .then(() => { assert(!fs.existsSync(dest), 'a wrong file is deleted'); console.log('update ok'); })
    .catch((e) => { fs.rmSync(dest, { force: true }); console.error(e); process.exit(1); });
}
