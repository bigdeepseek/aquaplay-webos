// Dev servers (stdlib only):
//   :8080  dist/, the app exactly as packaged
//   :8081  a mock IPTV provider: Xtream Codes API, M3U, XMLTV and a test stream.
// All names are made up. Login: demo / demo.
import http from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';

const APP_PORT = Number(process.env.APP_PORT || 8080);
const MOCK_PORT = Number(process.env.MOCK_PORT || 8081);
const HOST = process.env.HOST || '127.0.0.1';
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.webm': 'video/webm' };

function serveStatic(root, req, res) {
  const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '');
  let file = join(root, path);
  if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
  if (!file.startsWith(root) || !existsSync(file)) { res.writeHead(404); return res.end('not found'); }
  res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
  res.end(readFileSync(file));
}

// ---- synthetic catalogue -------------------------------------------------
const GROUPS = ['News', 'Sports', 'Movies', 'Kids', 'Documentary'];
const NAMES = ['Harbor News 24', 'Lumen News', 'Polar World', 'Kestrel Sports 1', 'Kestrel Sports 2', 'Pitchside', 'Cobalt Cinema', 'Amber Classics',
  'Night Owl Movies', 'Tiny Town', 'Bramble Kids', 'Deep Blue Docs', 'Summit Planet', 'Orbit Science', 'Granite Arena', 'Cedar Drama'];
const TITLES = ['Morning Desk', 'The Long Road', 'Matchday Live', 'Glacier Hours', 'Market Close', 'Quiet Harbor', 'The Last Lighthouse', 'Paper Moons',
  'Second Half', 'Wild Coast', 'Night Shift', 'Copper Valley', 'Studio Talk', 'The Crossing', 'Weather Watch', 'Final Whistle'];
const MOVIES = ['North Light', 'Iron Orchard', 'Silent Ferry', 'Glass River', 'Hollow Pines', 'Ember Road', 'Saltwater', 'The Ninth Bell',
  'Velvet Hours', 'Cinder Bay', 'Lantern Street', 'Blue Meridian'];
const SERIES = ['Harbor Lights', 'The Copper Years', 'Frontier Station', 'Kingfisher'];
const pal = ['#1c6dd0', '#d0431c', '#13a06b', '#8a2be2', '#d09a1c', '#c2185b', '#00838f', '#5d4037'];
const channels = NAMES.map((name, i) => ({ id: 100 + i, num: i + 1, name, group: GROUPS[i % GROUPS.length], archive: i % 3 === 0 }));
const svgText = (s) => s.replace(/[<&>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const logo = (i, label) => `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="120"><rect rx="18" width="200" height="120" fill="${pal[i % pal.length]}"/><text x="100" y="74" font-family="sans-serif" font-size="40" font-weight="700" fill="#fff" text-anchor="middle">${svgText(label)}</text></svg>`;
const poster = (i, title) => `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="600"><defs><linearGradient id="g" x2="0" y2="1"><stop offset="0" stop-color="${pal[i % pal.length]}"/><stop offset="1" stop-color="#05070d"/></linearGradient></defs><rect width="400" height="600" fill="url(#g)"/><text x="200" y="520" font-family="sans-serif" font-size="38" font-weight="800" fill="#fff" text-anchor="middle">${svgText(title.toUpperCase())}</text></svg>`;

function programmes(ch, from, to) {
  const out = []; const slot = 30 * 60 * 1000;
  let t = Math.floor(from / slot) * slot, k = ch.id;
  while (t < to) { const len = slot * (1 + (k % 3)); out.push({ start: t, end: t + len, title: TITLES[k % TITLES.length], desc: `A made-up programme on ${ch.name}.` }); t += len; k += 7; }
  return out;
}
const xmltvDate = (ms) => new Date(ms).toISOString().replace(/[-:T]/g, '').slice(0, 14) + ' +0000';
const esc = (s) => s.replace(/[<&>"']/g, (c) => `&#${c.charCodeAt(0)};`);

function xmltv(base) {
  const now = Date.now(), from = now - 2 * 864e5, to = now + 2 * 864e5;
  let x = '<?xml version="1.0" encoding="UTF-8"?>\n<tv generator-info-name="mock">\n';
  for (const c of channels) x += `<channel id="ch${c.id}"><display-name>${esc(c.name)}</display-name><icon src="${base}/logo/${c.id}.svg"/></channel>\n`;
  for (const c of channels) for (const p of programmes(c, from, to))
    x += `<programme start="${xmltvDate(p.start)}" stop="${xmltvDate(p.end)}" channel="ch${c.id}"><title>${esc(p.title)}</title><desc>${esc(p.desc)}</desc></programme>\n`;
  return x + '</tv>\n';
}

function m3u(base) {
  let s = `#EXTM3U url-tvg="${base}/xmltv.php?username=demo&password=demo"\n`;
  for (const c of channels) s += `#EXTINF:-1 tvg-id="ch${c.id}" tvg-name="${c.name}" tvg-logo="${base}/logo/${c.id}.svg" group-title="${c.group}"${c.archive ? ' catchup="xc" catchup-days="3"' : ''},${c.name}\n${base}/live/demo/demo/${c.id}.ts\n`;
  MOVIES.forEach((m, i) => { s += `#EXTINF:-1 tvg-logo="${base}/poster/m${i}.svg" group-title="Movies VOD",${m}\n${base}/movie/demo/demo/${500 + i}.mp4\n`; });
  return s;
}

function xtream(base, q) {
  const a = q.get('action');
  const now = Math.floor(Date.now() / 1000);
  const vodCats = [{ category_id: '10', category_name: 'Drama', parent_id: 0 }, { category_id: '11', category_name: 'Action', parent_id: 0 }, { category_id: '12', category_name: 'Family', parent_id: 0 }];
  switch (a) {
    case null: case '': return {
      user_info: { username: 'demo', password: 'demo', auth: 1, status: 'Active', exp_date: String(now + 365 * 864e2), is_trial: '0', active_cons: '0', created_at: String(now - 864e3), max_connections: '2', allowed_output_formats: ['m3u8', 'ts'] },
      server_info: { url: new URL(base).hostname, port: String(MOCK_PORT), https_port: '', server_protocol: 'http', rtmp_port: '', timezone: 'UTC', timestamp_now: now, time_now: new Date().toISOString().slice(0, 19).replace('T', ' ') },
    };
    case 'get_live_categories': return GROUPS.map((g, i) => ({ category_id: String(i + 1), category_name: g, parent_id: 0 }));
    case 'get_live_streams': return channels.map((c) => ({ num: c.num, name: c.name, stream_type: 'live', stream_id: c.id, stream_icon: `${base}/logo/${c.id}.svg`, epg_channel_id: `ch${c.id}`, added: String(now - 864e3), category_id: String(GROUPS.indexOf(c.group) + 1), custom_sid: '', tv_archive: c.archive ? 1 : 0, direct_source: '', tv_archive_duration: c.archive ? 3 : 0 }));
    case 'get_vod_categories': return vodCats;
    case 'get_vod_streams': return MOVIES.map((m, i) => ({ num: i + 1, name: m, stream_type: 'movie', stream_id: 500 + i, stream_icon: `${base}/poster/m${i}.svg`, rating: (6 + (i % 4)).toFixed(1), rating_5based: 3.5, added: String(now - i * 864e2), category_id: vodCats[i % 3].category_id, container_extension: 'mp4', custom_sid: '', direct_source: '' }));
    case 'get_vod_info': { const i = Number(q.get('vod_id')) - 500; return { info: { movie_image: `${base}/poster/m${i}.svg`, backdrop_path: [], plot: `${MOVIES[i] || 'A film'}: a made-up story for testing.`, cast: 'Alex Doe, Sam Roe', director: 'Jo Poe', genre: vodCats[i % 3].category_name, releasedate: `${2015 + (i % 10)}-05-01`, duration: '01:42:00', duration_secs: 6120, rating: '7.4' }, movie_data: { stream_id: 500 + i, name: MOVIES[i], container_extension: 'mp4' } }; }
    case 'get_series_categories': return [{ category_id: '20', category_name: 'Drama Series', parent_id: 0 }];
    case 'get_series': return SERIES.map((s, i) => ({ num: i + 1, name: s, series_id: 900 + i, cover: `${base}/poster/s${i}.svg`, plot: `${s}: a made-up series.`, cast: 'Alex Doe', director: 'Jo Poe', genre: 'Drama', releaseDate: '2021-01-01', last_modified: String(now - i * 864e2), rating: '8.1', category_id: '20' }));
    case 'get_series_info': {
      const i = Number(q.get('series_id')) - 900; const eps = {};
      for (let s = 1; s <= 2; s++) eps[s] = Array.from({ length: 6 }, (_, e) => ({ id: String(7000 + i * 100 + s * 10 + e), episode_num: e + 1, title: `${SERIES[i]} S${s}E${e + 1}`, container_extension: 'mp4', info: { plot: 'A made-up episode.', duration_secs: 2700, duration: '00:45:00', movie_image: `${base}/poster/s${i}.svg` }, season: s }));
      return { seasons: [1, 2].map((s) => ({ season_number: s, name: `Season ${s}`, episode_count: 6 })), info: { name: SERIES[i], cover: `${base}/poster/s${i}.svg`, plot: 'A made-up series.', genre: 'Drama', rating: '8.1' }, episodes: eps };
    }
    case 'get_short_epg': case 'get_simple_data_table': {
      const c = channels.find((x) => x.id === Number(q.get('stream_id')));
      if (!c) return { epg_listings: [] };
      const b64 = (s) => Buffer.from(s).toString('base64');
      return { epg_listings: programmes(c, Date.now() - 864e5, Date.now() + 864e5).map((p, k) => ({ id: String(k), epg_id: `ch${c.id}`, title: b64(p.title), description: b64(p.desc), lang: '', start: new Date(p.start).toISOString().slice(0, 19).replace('T', ' '), end: new Date(p.end).toISOString().slice(0, 19).replace('T', ' '), start_timestamp: String(p.start / 1000), stop_timestamp: String(p.end / 1000), channel_id: `ch${c.id}`, has_archive: c.archive && p.end < Date.now() ? 1 : 0, now_playing: p.start <= Date.now() && p.end > Date.now() ? 1 : 0 })) };
    }
    default: return [];
  }
}

function mock(req, res) {
  const u = new URL(req.url, `http://${req.headers.host}`);
  const base = `http://${req.headers.host}`;
  const send = (code, type, body) => { res.writeHead(code, { 'content-type': type, 'access-control-allow-origin': '*', 'cache-control': 'no-store' }); res.end(body); };
  const p = u.pathname;
  let m;
  if (p === '/player_api.php') {
    if (u.searchParams.get('username') !== 'demo' || u.searchParams.get('password') !== 'demo') return send(200, 'application/json', JSON.stringify({ user_info: { auth: 0 } }));
    return send(200, 'application/json', JSON.stringify(xtream(base, u.searchParams)));
  }
  if (p === '/get.php') return send(200, 'audio/x-mpegurl', m3u(base));
  if (p === '/xmltv.php' || p === '/epg.xml') return send(200, 'application/xml', xmltv(base));
  if ((m = /^\/logo\/(\d+)\.svg$/.exec(p))) { const c = channels.find((x) => x.id === +m[1]); return send(200, 'image/svg+xml', logo(+m[1], c ? c.name.split(' ')[0].slice(0, 7) : '?')); }
  if ((m = /^\/poster\/([ms])(\d+)\.svg$/.exec(p))) return send(200, 'image/svg+xml', poster(+m[2] + (m[1] === 's' ? 3 : 0), (m[1] === 'm' ? MOVIES : SERIES)[+m[2]] || '?'));
  if (/^\/(live|movie|series|timeshift)\//.test(p)) {
    const f = 'out/media/test.webm';
    if (!existsSync(f)) return send(404, 'text/plain', 'no test media yet; run node e2e/make-media.mjs once to generate it');
    return send(200, 'video/webm', readFileSync(f));
  }
  send(404, 'text/plain', 'not found');
}

http.createServer((q, s) => serveStatic(join(process.cwd(), 'dist'), q, s)).listen(APP_PORT, HOST);
http.createServer(mock).listen(MOCK_PORT, HOST);
console.log(`app http://127.0.0.1:${APP_PORT}  ·  mock provider http://127.0.0.1:${MOCK_PORT}`);
