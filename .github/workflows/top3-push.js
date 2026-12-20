// Daily "today's top 3 deals" push for TruePick. Runs in GitHub Actions.
const admin = require('firebase-admin');
const sa = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);
admin.initializeApp({ credential: admin.credential.cert(sa) });
const db = admin.firestore();

const now = Date.now();
const DAY = 864e5;

function usable(d, hidden) {
  if (!d || !d.title || d.sample) return false;
  if (d.ended) return false;
  if (typeof d.expiresAt === 'number' && d.expiresAt > 0 && d.expiresAt < now) return false;
  if (hidden.includes(d.category)) return false;
  return true;
}
function pct(d) {
  return d.oldPrice > d.newPrice && d.oldPrice > 0 ? Math.round((1 - d.newPrice / d.oldPrice) * 100) : 0;
}

(async () => {
  // hidden categories (set in the app's admin settings)
  let hidden = [];
  try {
    const ss = await db.collection('settings').get();
    ss.forEach(x => { const h = (x.data() || {}).hiddenCats; if (Array.isArray(h)) hidden = hidden.concat(h); });
  } catch (e) {}

  const [ds, cs] = await Promise.all([
    db.collection('deals').orderBy('createdAt', 'desc').limit(150).get(),
    db.collection('dcount').get()
  ]);
  const cnt = {};
  cs.forEach(x => { cnt[x.id] = x.data() || {}; });

  const deals = [];
  ds.forEach(x => { const d = x.data(); d.id = x.id; if (usable(d, hidden)) deals.push(d); });

  // score: people's clicks and saves count most, plus discount; fresh deals (last 5 days) first
  deals.forEach(d => {
    const c = cnt[d.id] || {};
    const age = (now - (d.createdAt || 0)) / DAY;
    d._s = (c.c || 0) * 3 + (c.s || 0) * 2 + (c.v || 0) * 0.2 + pct(d) * 0.5 + (age <= 5 ? 50 : 0) - Math.min(age, 30);
  });
  deals.sort((a, b) => b._s - a._s);
  const top = deals.slice(0, 3);
  if (top.length < 1) { console.log('no deals to send'); return; }

  const short = t => String(t).replace(/\s+/g, ' ').slice(0, 42);
  const price = d => (typeof d.newPrice === 'number' && isFinite(d.newPrice)) ? ' ₹' + d.newPrice : '';
  const body = top.map((d, i) => (i + 1) + '. ' + short(d.title) + price(d)).join('\n');
  const title = '🔥 இன்றைய டாப் ' + top.length + ' டீல்ஸ்';
  console.log(title + '\n' + body);

  const ts = await db.collection('pushtokens').get();
  const tokens = [];
  ts.forEach(x => { const t = (x.data() || {}).t; if (t) tokens.push({ id: x.id, t }); });
  console.log('tokens:', tokens.length);

  let ok = 0, bad = 0;
  for (let i = 0; i < tokens.length; i += 500) {
    const part = tokens.slice(i, i + 500);
    const res = await admin.messaging().sendEachForMulticast({
      tokens: part.map(x => x.t),
      data: { title, body, url: 'https://nesamdeals.github.io/' },
      webpush: { headers: { Urgency: 'high', TTL: '43200' } }
    });
    ok += res.successCount;
    for (let j = 0; j < res.responses.length; j++) {
      const r = res.responses[j];
      if (!r.success) {
        const code = r.error && r.error.code;
        console.log('FAIL', code, r.error && r.error.message);
        if (code === 'messaging/registration-token-not-registered' || code === 'messaging/invalid-registration-token') {
          bad++; await db.collection('pushtokens').doc(part[j].id).delete().catch(() => {});
        }
      }
    }
  }
  console.log('sent:', ok, 'removed dead tokens:', bad);
})().catch(e => { console.error(e); process.exit(1); });
