// Finds a team on vlr.gg by name (vlr.gg search) for Admin > Challenger orgs > "Find missing logos". Returns the first team
// result's id and name; the page then reads that team through /api/vlrteam. Browsers can't read vlr.gg directly (no CORS).
const UA = 'Mozilla/5.0 (compatible; VCTDraftManager/1.0)';
const DARK = 'settings=%7B%22dark_mode%22%3A1%7D';
const txt = s => s.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&#039;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();
module.exports = async (req, res) => {
  const q = String((req.query && req.query.q) || '').trim().slice(0, 60);
  if (!q) { res.status(400).json({ error: 'Give a team name.' }); return; }
  try {
    let cookie = DARK, h = '';
    for (let i = 0; i < 2 && !h.includes('wf-'); i++) {
      const r = await fetch('https://www.vlr.gg/search/?q=' + encodeURIComponent(q) + '&type=teams', { headers: { 'User-Agent': UA, 'Accept': 'text/html', Cookie: cookie } });
      h = await r.text();
      const sc = r.headers.get('set-cookie');
      if (sc) cookie = DARK + '; ' + sc.split(/,(?=\s*[^;,]+=)/).map(c => c.split(';')[0].trim()).join('; ');
    }
    const out = [];
    for (const m of h.matchAll(/<a[^>]+href="\/team\/(\d{1,7})\/[^"]*"[^>]*>([\s\S]*?)<\/a>/g)) {
      const nm = txt((m[2].match(/<span class="sr-name">([\s\S]*?)<\/span>/) || m[2].match(/<div class="search-item-title">([\s\S]*?)<\/div>/) || [])[1] || m[2]);
      if (nm && !out.some(x => x.id === m[1])) out.push({ id: m[1], name: nm.slice(0, 40) });
      if (out.length >= 5) break;
    }
    if (!out.length) { res.status(404).json({ error: 'No team by that name on vlr.gg.' }); return; }
    const norm = s => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
    const best = out.find(x => norm(x.name) === norm(q)) || out[0];
    res.setHeader('Cache-Control', 's-maxage=86400');
    res.status(200).json({ ...best, all: out });
  } catch (e) { res.status(502).json({ error: 'vlr.gg could not be read.' }); }
};
