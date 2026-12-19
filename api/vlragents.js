// Reads a vlr.gg event's agents page (vlr.gg/event/agents/<id>/...) for the admin pick-rate import: for every map played,
// the number of games and each agent's pick rate (the share of team-maps that played the agent). Browsers can't read
// vlr.gg directly (no CORS), so this runs on Vercel.
const UA = 'Mozilla/5.0 (compatible; VCTDraftManager/1.0)';
async function page(url) {
  let cookie = '';
  for (let i = 0; i < 2; i++) {
    const r = await fetch(url, { headers: { 'User-Agent': UA, 'Accept': 'text/html', ...(cookie ? { Cookie: cookie } : {}) }, redirect: 'follow' });
    const t = await r.text();
    if (t.includes('mod-pr-global')) return t;
    const sc = r.headers.get('set-cookie');
    if (sc) cookie = sc.split(/,(?=\s*[^;,]+=)/).map(c => c.split(';')[0].trim()).join('; ');
  }
  return '';
}
const txt = s => s.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&#039;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();
function parse(h) {
  const name = txt((h.match(/<h1 class="(?:wf-title|event-header-main-title)"[^>]*>([\s\S]*?)<\/h1>/) || [])[1] || '').slice(0, 80);
  const i = h.indexOf('mod-pr-global');
  if (i < 0) return { name, maps: {} };
  const t = h.slice(i, h.indexOf('</table>', i));
  const head = t.slice(0, t.indexOf('</tr>'));
  const ags = [...head.matchAll(/agents\/([a-z0-9_-]+)\.png/g)].map(m => m[1]);
  const maps = {};
  for (const tr of t.split('</tr>').slice(1)) {
    const td = [...tr.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map(x => txt(x[1]));
    if (td.length < 4 + ags.length) continue;
    const map = td[0].replace(/^[A-Z]\s+/, '').trim(), n = parseInt(td[1], 10);
    if (!map || !/^[A-Za-z' ]{2,20}$/.test(map) || !(n > 0)) continue;
    const rates = {};
    ags.forEach((a, k) => { const v = parseFloat(td[4 + k]); if (Number.isFinite(v)) rates[a] = Math.max(0, Math.min(100, Math.round(v))); });
    maps[map] = { n, rates };
  }
  return { name, maps };
}
module.exports = async (req, res) => {
  const id = String((req.query && req.query.id) || '');
  if (!/^\d{1,6}$/.test(id)) { res.status(400).json({ error: 'Paste a vlr.gg event link, like vlr.gg/event/agents/3121/red-bull-home-ground-2026.' }); return; }
  try {
    const h = await page(`https://www.vlr.gg/event/agents/${id}`);
    if (!h) { res.status(502).json({ error: 'vlr.gg did not answer, or that event has no agent stats yet.' }); return; }
    const out = parse(h);
    if (!Object.keys(out.maps).length) { res.status(404).json({ error: 'That event has no map pick rates on vlr.gg yet.' }); return; }
    res.setHeader('Cache-Control', 's-maxage=3600');
    res.status(200).json(out);
  } catch (e) { res.status(502).json({ error: 'Could not read vlr.gg: ' + ((e && e.message) || 'unknown error') }); }
};
module.exports.parse = parse;
