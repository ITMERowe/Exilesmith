// Is there a newer release on GitHub? Only asks and offers the download page; nothing is downloaded here.
'use strict';
const LATEST = 'https://api.github.com/repos/ITMERowe/Exilesmith/releases/latest';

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

// { version, url } when there is one; null when up to date, offline or GitHub says no
async function findUpdate(current, hotfix) {
  try {
    const r = await fetch(LATEST, { headers: { 'User-Agent': 'Exilesmith', Accept: 'application/vnd.github+json' }, signal: AbortSignal.timeout(8000) });
    if (!r.ok) return null;
    const j = await r.json();
    const version = isUpdate(j, current, hotfix);
    return version && /^https:\/\/github\.com\//.test(j.html_url) ? { version, url: j.html_url } : null;
  } catch (_) { return null; }
}

module.exports = { findUpdate, newer };

if (require.main === module) {
  const assert = require('assert');
  assert(newer('v0.10.0', '0.9.1') && newer('v0.1.1', '0.1.0') && !newer('v0.1.0', '0.1.0') && !newer('v0.1.0', '0.2.0'));
  const r = { tag_name: 'v0.1.2', name: 'Exilesmith 0.1.2 hotfix 1' };
  assert(isUpdate(r, '0.1.2') === '0.1.2 hotfix 1' && !isUpdate(r, '0.1.2', 1) && !isUpdate(r, '0.1.3') && isUpdate(r, '0.1.1') === '0.1.2');
  findUpdate('0.0.0').then((u) => console.log('from 0.0.0:', u)).then(() => findUpdate('0.1.0')).then((u) => console.log('from 0.1.0:', u));
}
