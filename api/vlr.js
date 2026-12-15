// Reads one vlr.gg player page for the admin "Add a player" form: name, country, current team and per-agent stats.
// Uses the span asked for (60d, 90d or all; 60d by default) and falls back to all time when that span has no stats. Browsers can't read vlr.gg directly (no CORS), so this runs on Vercel.
const UA = 'Mozilla/5.0 (compatible; VCTDraftManager/1.0)';
async function page(url) {
  let cookie = '';
  for (let i = 0; i < 2; i++) {
    const r = await fetch(url, { headers: { 'User-Agent': UA, 'Accept': 'text/html', ...(cookie ? { Cookie: cookie } : {}) }, redirect: 'follow' });
    const t = await r.text();
    if (t.includes('wf-title')) return t;
    const sc = r.headers.get('set-cookie');
    if (sc) cookie = sc.split(/,(?=\s*[^;,]+=)/).map(c => c.split(';')[0].trim()).join('; ');
  }
  return '';
}
const txt = s => s.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&#039;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();
function parse(h) {
  const name = txt((h.match(/<h1 class="wf-title"[^>]*>([\s\S]*?)<\/h1>/) || [])[1] || '');
  const flag = ((h.match(/<i class="flag mod-([a-z]{2,3})"/) || [])[1]) || 'un';
  let team = '';
  const ct = h.indexOf('Current Teams');
  if (ct > 0) { const m = h.slice(ct, ct + 3000).match(/<div style="font-weight: 500;">([\s\S]*?)<\/div>/); if (m) team = txt(m[1]); }
  const rows = [];
  const t = h.indexOf('id="st-table"');
  if (t >= 0) {
    const body = h.slice(t, h.indexOf('</table>', t));
    for (const tr of body.match(/<tr>[\s\S]*?<\/tr>/g) || []) {
      const ag = (tr.match(/alt="([^"]+)"/) || [])[1];
      const td = [...tr.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map(x => txt(x[1]));
      if (!ag || td.length < 11) continue;
      const n = s => { const v = parseFloat(String(s).replace('%', '')); return Number.isFinite(v) ? v : null; };
      rows.push({ ag, maps: n((td[1].match(/\((\d+)\)/) || [])[1]), rnd: n(td[2]), rt: n(td[3]), acs: n(td[4]), kd: n(td[5]), kast: n(td[6]), adr: n(td[7]), kpr: n(td[8]), apr: n(td[9]), fkfd: n(td[10]) });
    }
  }
  return { name: name.slice(0, 24), flag, team: team.slice(0, 40), rows };
}
module.exports = async (req, res) => {
  const id = String((req.query && req.query.id) || '');
  if (!/^\d{1,8}$/.test(id)) { res.status(400).json({ error: 'Paste a vlr.gg player link, like vlr.gg/player/9/tenz.' }); return; }
  try {
    const want = ['60d', '90d', 'all'].includes(String(req.query.span)) ? String(req.query.span) : '60d';
    let out = null;
    for (const span of want === 'all' ? ['all'] : [want, 'all']) {
      const h = await page(`https://www.vlr.gg/player/${id}/?timespan=${span}`);
      if (!h) continue;
      const p = parse(h);
      if (!p.name) continue;
      out = { ...p, span };
      if (p.rows.some(r => r.rnd > 0)) break;
    }
    if (!out) { res.status(502).json({ error: 'vlr.gg did not answer. Try again in a minute.' }); return; }
    res.setHeader('Cache-Control', 's-maxage=3600');
    res.status(200).json(out);
  } catch (e) { res.status(502).json({ error: 'Could not read vlr.gg: ' + ((e && e.message) || 'unknown error') }); }
};
