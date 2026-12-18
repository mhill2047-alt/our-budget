/* Our Budget: sign-in (email link + Face ID passkeys) and the shared data connection (Supabase). */
(function(){
'use strict';
const C=window.OUR_BUDGET_CONFIG||{};
const LOCK_AFTER_MIN=10;               // lock again after this many minutes in the background
const LS={get(k){try{return localStorage.getItem(k)}catch{return null}},set(k,v){try{v==null?localStorage.removeItem(k):localStorage.setItem(k,v)}catch{}}};
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const gate=document.getElementById('gate');
let client=null,person=null,email=null,readyCbs=[],statusCbs=[],dbObj=null,hiddenAt=0,started=false;

function show(html){gate.hidden=false;gate.innerHTML=`<div class="box"><div class="logo">$</div>${html}</div>`;const f=gate.querySelector('input,button');if(f)setTimeout(()=>f.focus(),50)}
function hideGate(){gate.hidden=true;gate.innerHTML=''}
const status=t=>statusCbs.forEach(f=>f(t));
const canPasskey=async()=>{try{return !!window.PublicKeyCredential&&await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()}catch{return false}};

/* ---------- screens ---------- */
function screenLock(msg){
  show(`<h2>Our Budget</h2><p class="mut">Locked to keep your money info private.</p>
  <button id="g-pk">Unlock with Face ID</button>
  <button class="alt" id="g-email">Email me a sign-in link instead</button>
  ${msg?`<p class="err">${esc(msg)}</p>`:''}`);
  gate.querySelector('#g-pk').onclick=unlockPasskey;
  gate.querySelector('#g-email').onclick=()=>screenEmail();
}
function screenEmail(msg){
  show(`<h2>Sign in</h2><p class="mut">We’ll email you a sign-in link. Only the two of you can sign in.</p>
  <form id="g-f"><label for="g-e">Your email</label><input id="g-e" type="email" autocomplete="username webauthn" required value="${esc(LS.get('ob-email')||'')}">
  <button>Email me a sign-in link</button></form>${msg?`<p class="err">${esc(msg)}</p>`:''}
  ${pkOK?'<button class="alt" id="g-back">Unlock with Face ID</button>':''}`);
  gate.querySelector('#g-f').onsubmit=async e=>{e.preventDefault();
    const em=gate.querySelector('#g-e').value.trim().toLowerCase();if(!em)return;
    const b=gate.querySelector('#g-f button');b.disabled=true;b.textContent='Sending…';
    const {error}=await client.auth.signInWithOtp({email:em,options:{shouldCreateUser:false,emailRedirectTo:location.origin+location.pathname}});
    if(error){const m=/signup|not allowed|not found/i.test(error.message)?'That email isn’t set up for Our Budget.':/rate|seconds/i.test(error.message)?'Please wait a minute before asking for another code.':'Couldn’t send the code. Check your internet connection and try again.';return screenEmail(m)}
    LS.set('ob-email',em);screenCode(em)};
  const bk=gate.querySelector('#g-back');if(bk)bk.onclick=()=>{screenLock();unlockPasskey()};
}
function screenCode(em,msg){
  show(`<h2>Check your email</h2><p class="mut">We sent a sign-in link to <b>${esc(em)}</b>. Tap <b>Sign in</b> in that email on this phone. It can take a minute to arrive; check Spam too.</p>
  <p class="mut">If the email shows a number code instead, enter it here:</p>
  <form id="g-f"><label for="g-c">Code</label><input id="g-c" class="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]*" maxlength="10" required>
  <button>Sign in</button></form>${msg?`<p class="err">${esc(msg)}</p>`:''}
  <button class="alt" id="g-again">Use a different email</button>`);
  gate.querySelector('#g-f').onsubmit=async e=>{e.preventDefault();
    const code=gate.querySelector('#g-c').value.replace(/\D/g,'');if(code.length<6)return screenCode(em,'Enter the whole code.');
    const b=gate.querySelector('#g-f button');b.disabled=true;b.textContent='Checking…';
    const {error}=await client.auth.verifyOtp({email:em,token:code,type:'email'});
    if(error)return screenCode(em,/expired|invalid/i.test(error.message)?'That code didn’t work or has expired. Ask for a new one.':'Couldn’t sign in. Try again.');
    afterSignIn(true)};
  gate.querySelector('#g-again').onclick=()=>screenEmail();
}
function screenOfferPasskey(){
  show(`<h2>Use Face ID next time?</h2><p class="mut">Unlock Our Budget with Face ID instead of an email link. Your face never leaves your phone.</p>
  <button id="g-yes">Turn on Face ID</button><button class="alt" id="g-no">Not now</button><p class="err" id="g-m" hidden></p>`);
  gate.querySelector('#g-yes').onclick=async()=>{const ok=await addPasskey();if(ok)finish();else{const m=gate.querySelector('#g-m');m.hidden=false;m.textContent='Face ID wasn’t turned on. You can try again later in Settings.'}};
  gate.querySelector('#g-no').onclick=()=>{LS.set('ob-pk-later','1');finish()};
}

/* ---------- auth ---------- */
async function unlockPasskey(){
  const b=gate.querySelector('#g-pk');if(b){b.disabled=true;b.textContent='Waiting for Face ID…'}
  try{const {error}=await client.auth.signInWithPasskey();if(error)throw error;LS.set('ob-pk','1');afterSignIn(false)}
  catch(e){screenLock(/abort|cancel|NotAllowed/i.test(String(e?.name||'')+String(e?.message||''))?'Face ID was cancelled. Try again, or get an email sign-in link.':'Face ID didn’t work on this phone. Get an email sign-in link instead.')}
}
async function addPasskey(){
  try{const {error}=await client.auth.registerPasskey();if(error)throw error;LS.set('ob-pk','1');return true}
  catch(e){console.warn(e);return false}
}
async function afterSignIn(fresh){
  show('<p class="mut">Signing in…</p>');
  const {data:{user}}=await client.auth.getUser();
  if(!user){return screenEmail()}
  email=user.email||'';
  const {data,error}=await client.from('members').select('person').maybeSingle();
  if(error){status('');return screenEmail('Couldn’t check your account. Try again.')}
  if(!data){await client.auth.signOut({scope:'local'});return screenEmail('That email isn’t set up for Our Budget.')}
  person=data.person;
  if(fresh&&!LS.get('ob-pk')&&!LS.get('ob-pk-later')&&await canPasskey())return screenOfferPasskey();
  finish();
}
function finish(){hideGate();if(started)return;started=true;readyCbs.forEach(f=>f())}
async function signOut(){try{await client.auth.signOut({scope:'local'})}catch{}location.reload()}

document.addEventListener('visibilitychange',()=>{
  if(document.hidden){hiddenAt=Date.now();return}
  if(started&&hiddenAt&&Date.now()-hiddenAt>LOCK_AFTER_MIN*60e3)return signOut();
  if(started&&dbObj)dbObj._refresh();
});

/* ---------- shared data (a small document store on one table) ---------- */
const errOf=e=>{const s=String(e?.message||e||'');
  if(e?.code==='42501'||e?.status===401||e?.status===403||/JWT|permission|row-level/i.test(s))return {code:'denied',message:s};
  if(/fetch|network|Load failed|timeout/i.test(s)||e?.status===0)return {code:'unavailable',message:s};
  return {code:'error',message:s}};
function makeDb(){
  const store={},colSubs={},docSubs={};let loaded=false,pending=new Set(),flushQ=false;
  const M=c=>store[c]||(store[c]=new Map());
  const split=p=>{const i=p.indexOf('/');return [p.slice(0,i),p.slice(i+1)]};
  const snapCol=c=>({docs:[...M(c)].map(([id,d])=>({id,data:()=>d})),metadata:{fromCache:false}});
  const snapDoc=p=>{const [c,id]=split(p),d=M(c).get(id);return {exists:d!==undefined,data:()=>d,metadata:{fromCache:false}}};
  function touch(c){pending.add(c);if(flushQ)return;flushQ=true;queueMicrotask(()=>{flushQ=false;const cs=[...pending];pending.clear();
    for(const c of cs){(colSubs[c]||[]).forEach(f=>f.ok(snapCol(c)));for(const p in docSubs)if(p.startsWith(c+'/'))docSubs[p].forEach(f=>f.ok(snapDoc(p)))}})}
  async function loadAll(){
    const rows=[];
    for(let from=0;;from+=1000){
      const {data,error}=await client.from('docs').select('col,id,data').order('col').order('id').range(from,from+999);
      if(error)throw errOf(error);rows.push(...data);if(data.length<1000)break}
    const seen=new Set(Object.keys(store));for(const c in store)store[c].clear();
    for(const r of rows){M(r.col).set(r.id,r.data);seen.add(r.col)}
    for(const c of new Set([...seen,...Object.keys(colSubs),...Object.keys(docSubs).map(p=>split(p)[0])]))touch(c);
    loaded=true;
  }
  const failAll=e=>{for(const c in colSubs)colSubs[c].forEach(f=>f.err&&f.err(e));for(const p in docSubs)docSubs[p].forEach(f=>f.err&&f.err(e))};
  let refreshing=null;
  const refresh=()=>refreshing||(refreshing=loadAll().then(()=>status('Synced'),e=>failAll(e)).finally(()=>refreshing=null));
  client.channel('docs-live').on('postgres_changes',{event:'*',schema:'public',table:'docs'},pl=>{
    if(pl.eventType==='DELETE'){const o=pl.old||{};if(o.col){M(o.col).delete(o.id);touch(o.col)}}
    else{const n=pl.new||{};if(n.col){M(n.col).set(n.id,n.data);touch(n.col)}}
  }).subscribe(st=>{if(st==='SUBSCRIBED'&&loaded)refresh();else if(st==='CHANNEL_ERROR'||st==='TIMED_OUT')status('Live updates paused. Reopen the app to refresh.')});
  const write=async(fn,c)=>{touch(c);const {error}=await fn();if(error){refresh();throw errOf(error)}};
  const docRef=p=>{const [c,id]=split(p);return {
    set:d=>{M(c).set(id,d);return write(()=>client.from('docs').upsert({col:c,id,data:d},{onConflict:'col,id'}),c)},
    update:d=>{M(c).set(id,{...(M(c).get(id)||{}),...d});return write(()=>client.rpc('doc_merge',{p_col:c,p_id:id,p_patch:d}),c)},
    delete:()=>{M(c).delete(id);return write(()=>client.from('docs').delete().match({col:c,id}),c)},
    onSnapshot:(ok,err)=>{(docSubs[p]||(docSubs[p]=[])).push({ok,err});if(loaded)ok(snapDoc(p))}}};
  const db={
    doc:docRef,
    collection:c=>({
      add:d=>docRef(c+'/'+Date.now().toString(36)+Math.random().toString(36).slice(2,8)).set(d),
      onSnapshot:(ok,err)=>{(colSubs[c]||(colSubs[c]=[])).push({ok,err});if(loaded)ok(snapCol(c))}}),
    _refresh:refresh};
  return loadAll().then(()=>db);
}

/* ---------- start ---------- */
window.Cloud={
  onReady:f=>{readyCbs.push(f);if(started)f()},
  onStatus:f=>statusCbs.push(f),
  db:async()=>dbObj||(dbObj=await makeDb()),
  person:()=>person,email:()=>email,
  hasPasskey:()=>!!LS.get('ob-pk'),
  addPasskey:async()=>{const ok=await addPasskey();status(ok?'Face ID is on for this phone.':'Face ID wasn’t turned on.');return ok},
  signOut
};
let pkOK=false;
async function start(){
  pkOK=await canPasskey();
  if(!C.url||!C.anonKey||!window.supabase){show('<h2>Almost ready</h2><p>The app isn’t connected to its database yet. Add the project URL and key to config.js.</p>');return}
  client=window.supabase.createClient(C.url,C.anonKey,{auth:{storage:window.sessionStorage,storageKey:'ob-auth',persistSession:true,autoRefreshToken:true,detectSessionInUrl:true,flowType:'implicit'}});
  const fromLink=/access_token=|error_description=/.test(location.hash);
  const {data:{session}}=await client.auth.getSession();
  if(fromLink){const err=new URLSearchParams(location.hash.slice(1)).get('error_description');history.replaceState(null,'',location.pathname);
    if(!session)return screenEmail(err&&/expired|invalid/i.test(err)?'That sign-in link has expired. Ask for a new one.':'That sign-in link didn’t work. Ask for a new one.')}
  if(session)return afterSignIn(fromLink);
  (LS.get('ob-pk')||pkOK)?screenLock():screenEmail();
}
if('serviceWorker' in navigator&&location.protocol==='https:')navigator.serviceWorker.register('sw.js').catch(()=>{});
start();
})();
