import http from 'node:http'; import crypto from 'node:crypto'; import fs from 'node:fs';
const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
fs.writeFileSync('priv.pem', privateKey.export({ type: 'pkcs8', format: 'pem' }));
const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'k1', alg: 'RS256', use: 'sig' };
let comments = []; let ytCalls = 0;
http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  if (u.pathname === '/certs') return res.end(JSON.stringify({ keys: [jwk] }));
  if (u.pathname === '/set') { let b=''; req.on('data', d => b += d); req.on('end', () => { comments = JSON.parse(b); res.end('ok'); }); return; }
  if (u.pathname === '/yt/commentThreads') {
    ytCalls++;
    if (u.searchParams.get('key') !== 'test-key') { res.statusCode = 403; return res.end('{}'); }
    const items = [...comments].sort((a,b)=>Date.parse(b.t)-Date.parse(a.t)).map(c => ({ snippet: { videoId: c.v || 'vid1', topLevelComment: { id: c.id, snippet: {
      authorChannelId: { value: c.ch }, authorDisplayName: c.name, textOriginal: c.text, publishedAt: c.t, videoId: c.v || 'vid1' } } } }));
    return res.end(JSON.stringify({ items }));
  }
  res.statusCode = 404; res.end();
}).listen(8799, '127.0.0.1', () => console.log('mock up'));
