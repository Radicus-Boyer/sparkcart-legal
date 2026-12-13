import crypto from 'node:crypto'; import fs from 'node:fs';
const API='http://localhost:8787', O='https://sparkcart.fyi'; const priv=fs.readFileSync('priv.pem','utf8');
const b64=o=>Buffer.from(typeof o==='string'?o:JSON.stringify(o)).toString('base64url');
function jwt(claims,{kid='k1',alg='RS256',key=priv}={}){const h=b64({alg,kid,typ:'JWT'}),p=b64(claims);const s=crypto.sign('sha256',Buffer.from(h+'.'+p),key).toString('base64url');return h+'.'+p+'.'+s}
const now=()=>Math.floor(Date.now()/1000);
const good=(sub)=>jwt({iss:'https://accounts.google.com',aud:'test-client.apps.googleusercontent.com',sub,iat:now(),exp:now()+3600});
let fails=0; const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m); if(!c) fails++};
async function call(path,{method='GET',body,cookie,origin=O,hdr=true}={}){const h={'Content-Type':'application/json'}; if(origin)h.Origin=origin; if(hdr)h['X-SparkCart']='1'; if(cookie)h.Cookie=cookie;
 const r=await fetch(API+path,{method,headers:h,body:body?JSON.stringify(body):undefined}); let j=null; try{j=await r.json()}catch{} return {s:r.status,j,c:r.headers.get('set-cookie'),h:r.headers}}
async function login(sub){const r=await call('/auth/google',{method:'POST',body:{credential:good(sub)}}); return {r,cookie:(r.c||'').split(';')[0]}}
const setC=c=>fetch('http://127.0.0.1:8799/set',{method:'POST',body:JSON.stringify(c)});
const scanNow=()=>fetch(API+'/__scheduled?cron=*/15+*+*+*+*');

// --- auth attacks
let r=await call('/auth/google',{method:'POST',body:{credential:good('222')},origin:null}); ok(r.s===403,'no Origin blocked '+r.s);
r=await call('/auth/google',{method:'POST',body:{credential:good('222')},origin:'https://evil.com'}); ok(r.s===403,'evil Origin blocked');
r=await call('/auth/google',{method:'POST',body:{credential:good('222')},hdr:false}); ok(r.s===403,'missing CSRF header blocked');
const evilKey=crypto.generateKeyPairSync('rsa',{modulusLength:2048}).privateKey;
r=await call('/auth/google',{method:'POST',body:{credential:jwt({iss:'accounts.google.com',aud:'test-client.apps.googleusercontent.com',sub:'999',exp:now()+99},{key:evilKey})}}); ok(r.s===401,'forged signature rejected');
r=await call('/auth/google',{method:'POST',body:{credential:jwt({iss:'accounts.google.com',aud:'other-app',sub:'999',exp:now()+99})}}); ok(r.s===401,'wrong audience rejected');
r=await call('/auth/google',{method:'POST',body:{credential:jwt({iss:'accounts.google.com',aud:'test-client.apps.googleusercontent.com',sub:'999',exp:now()-999})}}); ok(r.s===401,'expired rejected');
r=await call('/auth/google',{method:'POST',body:{credential:jwt({iss:'evil.com',aud:'test-client.apps.googleusercontent.com',sub:'999',exp:now()+99})}}); ok(r.s===401,'bad issuer rejected');
const none=b64({alg:'none',kid:'k1'})+'.'+b64({iss:'accounts.google.com',aud:'test-client.apps.googleusercontent.com',sub:'999',exp:now()+99})+'.';
r=await call('/auth/google',{method:'POST',body:{credential:none}}); ok(r.s===401||r.s===400,'alg none rejected '+r.s);
r=await call('/me'); ok(r.s===401,'me without session 401');
r=await call('/me',{cookie:'sc='+'a'.repeat(64)}); ok(r.s===401,'fake session 401');

// --- user A
const A=await login('222'); ok(A.r.s===200 && /HttpOnly/.test(A.r.c) && /SameSite=Lax/.test(A.r.c),'login sets HttpOnly cookie');
ok(A.r.j.balance===0 && !A.r.j.linked,'new user 0 coins, not linked');
ok(A.r.h.get('access-control-allow-origin')===O,'CORS echoes only our origin');
r=await call('/board',{method:'POST',cookie:A.cookie,body:{text:'hello everyone'}}); ok(r.s===400,'cannot spend before linking');
r=await call('/admin/queue',{cookie:A.cookie}); ok(r.s===403,'normal user blocked from admin');
r=await call('/link/code',{method:'POST',cookie:A.cookie}); const code=r.j.code; ok(/^SPARK-[A-Z2-9]{6}$/.test(code),'link code '+code);
const B=await login('333'); const codeB=(await call('/link/code',{method:'POST',cookie:B.cookie})).j.code;

const T0=Date.now(); const t=(min)=>new Date(T0-min*1e3).toISOString();
await setC([
 {id:'c0',ch:'UCa',name:'@AlphaPlayer',text:'great video! (old, before link)',t:t(50)},
 {id:'c1',ch:'UCa',name:'@AlphaPlayer',text:'my code '+code.toLowerCase(),t:t(40)},
 {id:'c1b',ch:'UCa',name:'@AlphaPlayer',text:'linking again '+codeB,t:t(39)},
 {id:'c2',ch:'UCa',name:'@AlphaPlayer',text:'Jumper was my first harder level',t:t(30)},
 {id:'c3',ch:'UCa',name:'@AlphaPlayer',text:'Jumper was my first harder level',t:t(29)},
 {id:'c4',ch:'UCa',name:'@AlphaPlayer',text:'lol',t:t(28)},
 {id:'c5',ch:'UCa',name:'@AlphaPlayer',text:'lol lol lol lol',t:t(27)},
 {id:'c6',ch:'UCa',name:'@AlphaPlayer',text:'Deadlocked took me three weeks',t:t(26)},
 {id:'c7',ch:'UCa',name:'@AlphaPlayer',text:'keys keys keys is so funny honestly',t:t(25)},
 {id:'c8',ch:'UCa',name:'@AlphaPlayer',text:'one more comment for the cap test',t:t(24)},
 {id:'c9',ch:'UCOkSXnVJDc-URdE8vSELFOg',name:'SparkCart',text:'thanks for watching all',t:t(20)},
 {id:'c10',ch:'UCb',name:'@ThiefPlayer',text:'stealing '+code,t:t(10)},
]);
await scanNow(); await new Promise(r=>setTimeout(r,1500));
let ma=(await call('/me',{cookie:A.cookie})).j;
ok(ma.linked && ma.name==='@AlphaPlayer','A linked with channel name');
ok(ma.balance===1.75,'A balance 1 bonus + 3x0.25 cap = 1.75 -> '+ma.balance);
let mb=(await call('/me',{cookie:B.cookie})).j; ok(!mb.linked && mb.balance===0,'channel cannot link twice / stolen code useless');
await scanNow(); await new Promise(r=>setTimeout(r,1200));
ma=(await call('/me',{cookie:A.cookie})).j; ok(ma.balance===1.75,'rescan does not double credit');

r=await call('/board',{method:'POST',cookie:A.cookie,body:{text:'join my discord gg server'}}); ok(r.s===400,'discord blocked');
r=await call('/board',{method:'POST',cookie:A.cookie,body:{text:'visit cool.xyz now'}}); ok(r.s===400,'link blocked');
r=await call('/board',{method:'POST',cookie:A.cookie,body:{text:'<img src=x onerror=alert(1)> GD forever'}}); ok(r.s===200,'board post accepted (stored as text, shown with textContent)');
ok(r.j.me.balance===0.75,'board costs 1');
r=await call('/request',{method:'POST',cookie:A.cookie,body:{text:'Make a video about Bloodbath please'}}); ok(r.s===402,'request without 5 coins refused');

// --- admin
const ADM=await login('111111111111111111111'); ok(ADM.r.j.isAdmin,'owner is admin');
r=await call('/admin/grant',{method:'POST',cookie:ADM.cookie,body:{userId:1,coins:4.25,note:'member bonus'}}); ok(r.s===200,'grant');
ma=(await call('/me',{cookie:A.cookie})).j; ok(ma.balance===5,'A now 5 coins');
const race=await Promise.all(Array.from({length:6},(_,i)=>call('/request',{method:'POST',cookie:A.cookie,body:{text:'Race request number '+i+' please'}})));
ok(race.filter(x=>x.s===200).length===1,'6 parallel requests -> only 1 paid ('+race.map(x=>x.s).join(',')+')');
ma=(await call('/me',{cookie:A.cookie})).j; ok(ma.balance===0,'balance exactly 0, never negative: '+ma.balance);
let q=(await call('/admin/queue',{cookie:ADM.cookie})).j; ok(q.board.length===1 && q.requests.length===1,'queue shows pending');
r=await call('/admin/decide',{method:'POST',cookie:ADM.cookie,body:{kind:'request',id:q.requests[0].id,action:'reject'}}); ok(r.s===200,'reject request');
r=await call('/admin/decide',{method:'POST',cookie:ADM.cookie,body:{kind:'request',id:q.requests[0].id,action:'reject'}}); ok(r.s===409,'double reject blocked (no double refund)');
ma=(await call('/me',{cookie:A.cookie})).j; ok(ma.balance===5,'refund once -> 5');
r=await call('/admin/decide',{method:'POST',cookie:ADM.cookie,body:{kind:'board',id:q.board[0].id,action:'approve'}}); ok(r.s===200,'approve board');
const bd=(await call('/board')).j; ok(bd.posts.length===1 && bd.posts[0].name==='@AlphaPlayer','board shows approved post');
const lb=(await call('/leaderboard')).j; ok(lb.top[0].name==='@AlphaPlayer','leaderboard');
r=await call('/admin/grant',{method:'POST',cookie:ADM.cookie,body:{userId:1,coins:-50}}); ok(r.s===400,'grant cannot push below 0');
r=await call('/admin/grant',{method:'POST',cookie:ADM.cookie,body:{userId:1,coins:1e9}}); ok(r.s===400,'huge grant blocked');
r=await call('/admin/ban',{method:'POST',cookie:ADM.cookie,body:{userId:1,banned:true}}); r=await call('/me',{cookie:A.cookie}); ok(r.s===401||r.s===403,'banned user logged out '+r.s);
await call('/admin/ban',{method:'POST',cookie:ADM.cookie,body:{userId:1,banned:false}});
r=await call('/auth/google',{method:'POST',body:{credential:'x'.repeat(5000)}}); ok(r.s===413||r.s===400,'oversized token rejected '+r.s);
r=await call('/me/delete',{method:'POST',cookie:B.cookie,body:{confirm:'nope'}}); ok(r.s===400,'delete needs confirm');
r=await call('/me/delete',{method:'POST',cookie:B.cookie,body:{confirm:'DELETE'}}); ok(r.s===200,'delete account');
r=await call('/me',{cookie:B.cookie}); ok(r.s===401,'deleted account session gone');
let codes=[]; for(let i=0;i<12;i++) codes.push((await call('/auth/google',{method:'POST',body:{credential:good('444')}})).s); ok(codes.includes(429),'login rate limit: '+codes.join(','));
console.log(fails? fails+' FAILED':'ALL PASSED');
