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

// { version, url } when there is one; null when up to date, offline or GitHub says no
async function findUpdate(current) {
  try {
    const r = await fetch(LATEST, { headers: { 'User-Agent': 'Exilesmith', Accept: 'application/vnd.github+json' }, signal: AbortSignal.timeout(8000) });
    if (!r.ok) return null;
    const j = await r.json();
    return newer(j.tag_name, current) && /^https:\/\/github\.com\//.test(j.html_url) ? { version: j.tag_name.replace(/^v/i, ''), url: j.html_url } : null;
  } catch (_) { return null; }
}

module.exports = { findUpdate, newer };

if (require.main === module) {
  const assert = require('assert');
  assert(newer('v0.10.0', '0.9.1') && newer('v0.1.1', '0.1.0') && !newer('v0.1.0', '0.1.0') && !newer('v0.1.0', '0.2.0'));
  findUpdate('0.0.0').then((u) => console.log('from 0.0.0:', u)).then(() => findUpdate('0.1.0')).then((u) => console.log('from 0.1.0:', u));
}
