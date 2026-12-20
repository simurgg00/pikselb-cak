const express = require('express');
const http = require('http');
const { WebSocketServer } = require('ws');
const { TikTokLiveConnection, WebcastEvent, ControlEvent } = require('tiktok-live-connector');

const app = express();
app.use(express.static('public'));
const server = http.createServer(app);
const wss = new WebSocketServer({ server });

wss.on('connection', () => console.log('WS bağlandı | toplam:', wss.clients.size));
wss.on('close', () => console.log('WS kapandı'));

const send = (o) => {
  const m = JSON.stringify(o);
  wss.clients.forEach((c) => { if (c.readyState === 1) c.send(m); });
};

// Profil fotoğrafını tarayıcıya bu sunucu üzerinden veriyoruz (CORS sorunu olmasın diye).
// Sadece TikTok'un resim sunucularına izin var.
const OK_HOST = /(^|\.)(tiktokcdn[\w-]*\.com|ibyteimg\.com|byteimg\.com|tiktokv\.com|tiktok\.com|muscdn\.com)$/i;
app.get('/img', async (req, res) => {
  try {
    let u = new URL(String(req.query.u || ''));
    let r = null;
    for (let hop = 0; hop < 4; hop++) {
      if (u.protocol !== 'https:' || !OK_HOST.test(u.hostname)) { console.log('IMG reddedildi:', u.hostname); return res.status(400).end(); }
      r = await fetch(u, { redirect: 'manual', headers: { 'user-agent': 'Mozilla/5.0', referer: 'https://www.tiktok.com/' } });
      const loc = r.headers.get('location');
      if (r.status >= 300 && r.status < 400 && loc) { u = new URL(loc, u); continue; }
      break;
    }
    if (!r.ok) { console.log('IMG hata:', r.status, u.hostname); return res.status(502).end(); }
    const ct = r.headers.get('content-type') || '';
    if (!ct.startsWith('image/')) { console.log('IMG tür hatası:', ct, u.hostname); return res.status(415).end(); }
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.length > 3e6) return res.status(413).end();
    res.set('content-type', ct);
    res.set('cache-control', 'public,max-age=3600');
    res.set('access-control-allow-origin', '*');
    res.send(buf);
  } catch (e) {
    console.log('IMG istisna:', e.message || e);
    res.status(500).end();
  }
});

// Hediye numarası -> ad (bilinenler). Eksikleri loglardan öğrenip buraya ekleriz.
const IDS = { 5655: 'Gül', 5269: 'TikTok', 5487: 'Parmak kalp' };

const USER = process.env.TIKTOK_USER;
let retrying = false;
const streaks = {};

const who = (u) => (u && (u.uniqueId || u.nickname || (u.userId && String(u.userId)))) || '';
const avatarOf = (u) => {
  if (!u) return '';
  const urls = [];
  const grab = (x, d) => {
    if (!x || d > 4) return;
    if (typeof x === 'string') { if (/^https?:\/\//i.test(x)) urls.push(x); return; }
    if (Array.isArray(x)) { x.forEach((y) => grab(y, d + 1)); return; }
    if (typeof x === 'object') { ['urls', 'url', 'urlList', 'urllist'].forEach((k) => grab(x[k], d + 1)); }
  };
  ['avatarLarge', 'avatarLarger', 'avatarMedium', 'avatarThumb', 'profilePicture', 'profilePictureUrl'].forEach((k) => grab(u[k], 0));
  const fixed = urls.map((x) => x.replace(/\.heic(\?|$)/i, '.jpeg$1'));
  const best = fixed.find((x) => !/\.heic/i.test(x)) || '';
  if (!avatarLogged) { avatarLogged = true; console.log('AVATAR örnek:', urls.length, 'adet;', (best || 'YOK').slice(0, 140), '| alanlar:', Object.keys(u).slice(0, 25).join(',')); }
  return best;
};
let avatarLogged = false;

function start() {
  retrying = false;
  const t = new TikTokLiveConnection(USER, {});

  t.on(WebcastEvent.CHAT, (d) => {
    const nick = who(d.user);
    const txt = String(d.comment || d.text || d.content || (d.common && d.common.describe) || '');
    console.log('YORUM GELDİ:', nick, '=>', txt, '| aktif istemci:', wss.clients.size, '| alanlar:', Object.keys(d).join(','));
    if (!nick) return;
    send({ type: 'chat', user: nick, avatar: avatarOf(d.user), text: txt });
  });

  if (WebcastEvent.FOLLOW) {
    t.on(WebcastEvent.FOLLOW, (d) => {
      const nick = who(d.user);
      if (nick) send({ type: 'follow', user: nick, avatar: avatarOf(d.user) });
    });
  }

  t.on(WebcastEvent.GIFT, (d) => {
    const nick = who(d.user);
    if (!nick) { console.log('KULLANICI ADI BOŞ:', JSON.stringify(d.user || {}).slice(0, 300)); return; }
    const name = IDS[d.giftId] || d.giftName || (d.giftDetails && d.giftDetails.giftName) || '';
    const dia = (d.giftDetails && d.giftDetails.diamondCount) || d.diamondCount || 1;
    const rc = d.repeatCount || 1;
    const key = nick + ':' + d.giftId;
    const now = Date.now();
    const prev = streaks[key] && now - streaks[key].t < 15000 ? streaks[key] : null;
    let add;
    if (d.repeatEnd) {
      add = prev ? Math.max(0, rc - prev.n) : rc;
      delete streaks[key];
    } else {
      add = prev && rc > prev.n ? rc - prev.n : rc;
      streaks[key] = { n: rc, t: now };
    }
    console.log('HEDİYE:', name, 'x' + rc, 'id=' + d.giftId, 'jeton=' + dia, 'eklenen=' + add);
    if (add > 0) send({ type: 'gift', user: nick, avatar: avatarOf(d.user), giftId: d.giftId, gift: name, diamonds: dia, count: add });
  });

  const retry = () => {
    if (retrying) return;
    retrying = true;
    setTimeout(start, 15000);
  };
  t.on(ControlEvent.DISCONNECTED, retry);

  t.connect()
    .then(() => console.log('TikTok bağlandı:', USER))
    .catch((e) => { console.log('Bağlantı hatası:', e.message || e); retry(); });
}

if (USER) start(); else console.log('TIKTOK_USER tanımlı değil');

server.listen(process.env.PORT || 3000, () => console.log('Sunucu hazır'));
