// Reads a vlr.gg team page (vlr.gg/team/<id>/...) for Admin > Challenger orgs: name, tag, country, logo and current players.
// Browsers can't read vlr.gg directly (no CORS), so this runs on Vercel. The logo comes back as a data URL so the page can
// resize it and take its colour without hitting cross-origin canvas limits.
const UA = 'Mozilla/5.0 (compatible; VCTDraftManager/1.0)';
// vlr's dark mode (the "settings" cookie) serves the logo versions made for dark backgrounds, which suit this site.
const DARK = 'settings=%7B%22dark_mode%22%3A1%7D';
async function page(url) {
  let cookie = DARK;
  for (let i = 0; i < 2; i++) {
    const r = await fetch(url, { headers: { 'User-Agent': UA, 'Accept': 'text/html', ...(cookie ? { Cookie: cookie } : {}) }, redirect: 'follow' });
    const t = await r.text();
    if (t.includes('team-header-name')) return t;
    const sc = r.headers.get('set-cookie');
    if (sc) cookie = [DARK, ...sc.split(/,(?=\s*[^;,]+=)/).map(c => c.split(';')[0].trim()).filter(c => !c.startsWith('settings='))].join('; ');
  }
  return '';
}
const txt = s => s.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&#039;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();
function parse(h) {
  const name = txt((h.match(/<h1 class="wf-title"[^>]*>([\s\S]*?)<\/h1>/) || [])[1] || '').slice(0, 40);
  const tag = txt((h.match(/<h2 class="wf-title team-header-tag">([\s\S]*?)<\/h2>/) || [])[1] || '').slice(0, 8);
  const ch = h.slice(h.indexOf('team-header-country'), h.indexOf('team-header-country') + 300);
  const flag = (ch.match(/flag mod-([a-z]{2})/) || [])[1] || '';
  const lg = h.slice(h.indexOf('team-header-logo'), h.indexOf('team-header-logo') + 400);
  let logo = (lg.match(/<img src="([^"]+)"/) || [])[1] || '';
  if (/\/img\/vlr\/tmp\/|\/img\/base\//.test(logo)) logo = '';
  if (logo.startsWith('//')) logo = 'https:' + logo; else if (logo.startsWith('/')) logo = 'https://www.vlr.gg' + logo;
  // Players only: the roster block runs from the "players" label to the "staff" label.
  const a = h.search(/wf-module-label[^>]*>\s*players/i);
  let ros = a < 0 ? '' : h.slice(a);
  const b = ros.search(/wf-module-label[^>]*>\s*staff/i);
  if (b > 0) ros = ros.slice(0, b);
  const players = [];
  for (const m of ros.matchAll(/href="\/player\/(\d+)\/[^"]*"[\s\S]*?team-roster-item-name-alias">([\s\S]*?)<\/div>/g)) {
    const f = (m[2].match(/flag mod-([a-z]{2})/) || [])[1] || '';
    const n = txt(m[2]).slice(0, 24);
    if (n && !players.some(p => p.vid === m[1])) players.push({ vid: m[1], name: n, flag: f });
  }
  return { name, tag, flag, logo, players: players.slice(0, 8) };
}
module.exports = async (req, res) => {
  const id = String((req.query && req.query.id) || '');
  if (!/^\d{1,6}$/.test(id)) { res.status(400).json({ error: 'Paste a vlr.gg team link, like vlr.gg/team/10376/contra.' }); return; }
  try {
    const h = await page(`https://www.vlr.gg/team/${id}/`);
    if (!h) { res.status(502).json({ error: 'vlr.gg did not answer, or that team does not exist.' }); return; }
    const out = parse(h);
    if (!out.name) { res.status(404).json({ error: 'Could not find a team on that page.' }); return; }
    if (out.logo && /^https:\/\/(owcdn\.net|www\.vlr\.gg)\//.test(out.logo)) {
      try {
        const r = await fetch(out.logo, { headers: { 'User-Agent': UA } });
        const ct = (r.headers.get('content-type') || 'image/png').split(';')[0];
        const buf = Buffer.from(await r.arrayBuffer());
        out.logo = r.ok && /^image\/(png|jpeg|webp|gif)$/.test(ct) && buf.length < 1.5e6 ? `data:${ct};base64,${buf.toString('base64')}` : '';
      } catch (e) { out.logo = ''; }
    } else out.logo = '';
    res.setHeader('Cache-Control', 's-maxage=3600');
    res.status(200).json({ id, ...out });
  } catch (e) { res.status(502).json({ error: 'Could not read vlr.gg: ' + ((e && e.message) || 'unknown error') }); }
};
module.exports.parse = parse;
