'use strict';
// مزامنة مشفّرة مع مستودع GitHub خاص: ما يُرفع هو بيانات مشفّرة فقط (AES-GCM) ومفتاحها لا يغادر الجهاز
const SY={cfg:null,busy:false,again:false,timer:0,state:'idle',msg:''};
const toB64=u=>{let s='';for(let i=0;i<u.length;i+=0x8000)s+=String.fromCharCode.apply(null,u.subarray(i,i+0x8000));return btoa(s)};
const fromB64=s=>Uint8Array.from(atob(s.replace(/\s/g,'')),c=>c.charCodeAt(0));
const u8=b=>b instanceof Uint8Array?b:new Uint8Array(b);
const cat=(...a)=>{const o=new Uint8Array(a.reduce((n,x)=>n+x.length,0));let i=0;for(const x of a){o.set(x,i);i+=x.length}return o};
async function gitSha(u){const h=te.encode(`blob ${u.length}\0`);return[...new Uint8Array(await crypto.subtle.digest('SHA-1',cat(h,u)))].map(x=>x.toString(16).padStart(2,'0')).join('')}
const MAX_FILE=25*1048576;

async function gh(path,opt={}){
  let r;try{r=await fetch('https://api.github.com/repos/'+SY.cfg.repo+path,{method:opt.method||'GET',cache:'no-store',headers:{Authorization:'Bearer '+SY.cfg.token,Accept:'application/vnd.github+json',...(opt.body?{'Content-Type':'application/json'}:{})},body:opt.body&&JSON.stringify(opt.body)})}
  catch{const e=Error('تعذّر الاتصال بـ GitHub');e.offline=true;throw e}
  if(!r.ok){const e=Error({401:'رمز GitHub غير صحيح أو منتهي',403:'لا توجد صلاحية أو تم تجاوز الحد المسموح',404:'المستودع غير موجود أو الرمز لا يملك صلاحية عليه',409:'المستودع فارغ: أنشئه مع ملف README',422:'تعارض في GitHub، ستُعاد المحاولة'}[r.status]||'خطأ من GitHub '+r.status);e.status=r.status;throw e}
  return r.status===204?null:r.json()}

function syncLabel(){if(!SY.cfg)return'';if(SY.state==='busy')return'المزامنة: جارٍ الرفع…';if(SY.state==='err')return'المزامنة: '+SY.msg;if(SY.state==='off')return'المزامنة: بانتظار الاتصال';
  return localStorage.cvLast?'المزامنة: آخر رفع '+new Date(+localStorage.cvLast).toLocaleTimeString('ar-EG-u-nu-latn',{hour:'2-digit',minute:'2-digit'}):'المزامنة: لم يتم الرفع بعد'}
function syStatus(s,m=''){SY.state=s;SY.msg=m;const a=document.querySelector('#sy'),b=document.querySelector('#gst');if(a)a.textContent=syncLabel();if(b)b.textContent=syncLabel()}

async function loadCfg(){try{const r=await get('settings','sync');SY.cfg=r?await openJSON(r,KEY):null}catch{SY.cfg=null}}
async function saveCfg(c){SY.cfg=c;await commit([c?['settings',{id:'sync',...await sealJSON(c)}]:['settings',null,'sync']])}

async function remoteState(){
  const info=await gh(''),br=info.default_branch;let head;
  try{head=(await gh('/git/ref/heads/'+br)).object.sha}catch(e){if(e.status===404||e.status===409)throw Error('المستودع فارغ: أنشئه مع ملف README');throw e}
  const base=(await gh('/git/commits/'+head)).tree.sha,t=await gh('/git/trees/'+base+'?recursive=1');
  return{br,head,base,remote:new Map(t.tree.filter(x=>x.type==='blob'&&x.path.startsWith('data/')).map(x=>[x.path,x.sha]))}}

async function syncNow(){
  if(!SY.cfg)return;if(SY.busy){SY.again=true;return}
  if(!navigator.onLine){syStatus('off');return}
  SY.busy=true;syStatus('busy');let skipped=0;
  try{
    const{br,head,base,remote}=await remoteState();
    if(!localStorage.cvSynced&&remote.size){SY.needRestore=true;throw Error('يوجد بيانات على GitHub. استعدها من الإعدادات أولاً')}
    const changes=[],keep=new Set();
    const put=async(path,u)=>{keep.add(path);if(remote.get(path)!==await gitSha(u)){const b=await gh('/git/blobs',{method:'POST',body:{content:toB64(u),encoding:'base64'}});changes.push({path,mode:'100644',type:'blob',sha:b.sha})}};
    const lock=await get('settings','lock');
    await put('data/lock.json',te.encode(JSON.stringify({salt:toB64(u8(lock.salt)),iv:toB64(u8(lock.iv)),d:toB64(u8(lock.d))})));
    for(const c of await all('customers'))await put(`data/customers/${c.id}.json`,te.encode(JSON.stringify({id:c.id,iv:toB64(u8(c.iv)),d:toB64(u8(c.d))})));
    const ids=await req(db.transaction('attachments').objectStore('attachments').getAllKeys());
    for(const id of ids){const path=`data/files/${id}.bin`;keep.add(path);if(remote.has(path))continue;
      const r=await get('attachments',id);if(!r)continue;const d=u8(r.d);if(d.length>MAX_FILE){skipped++;continue}
      const b=await gh('/git/blobs',{method:'POST',body:{content:toB64(cat(te.encode(r.cid),u8(r.iv),d)),encoding:'base64'}});changes.push({path,mode:'100644',type:'blob',sha:b.sha})}
    for(const p of remote.keys())if(!keep.has(p))changes.push({path:p,mode:'100644',type:'blob',sha:null});
    if(changes.length){
      const tr=await gh('/git/trees',{method:'POST',body:{base_tree:base,tree:changes}});
      const cm=await gh('/git/commits',{method:'POST',body:{message:'sync '+new Date().toISOString(),tree:tr.sha,parents:[head]}});
      await gh('/git/refs/heads/'+br,{method:'PATCH',body:{sha:cm.sha}})}
    localStorage.cvSynced='1';localStorage.cvLast=Date.now();SY.needRestore=false;
    syStatus(skipped?'err':'ok',skipped?`تم الرفع مع تجاهل ${skipped} ملف أكبر من 25 MB`:'')
  }catch(e){syStatus(e.offline?'off':'err',e.message)}
  finally{SY.busy=false;if(SY.again){SY.again=false;setTimeout(syncNow,500)}}}

async function restoreRemote(pass){
  const{remote}=await remoteState();if(!remote.has('data/lock.json'))throw Error('لا توجد بيانات على GitHub');
  const blob=async p=>fromB64((await gh('/git/blobs/'+remote.get(p))).content);
  const L=JSON.parse(td.decode(await blob('data/lock.json')));let raw;
  try{raw=await openLock({salt:fromB64(L.salt),iv:fromB64(L.iv),d:fromB64(L.d)},pass)}catch{throw Error('كلمة المرور لا تطابق بيانات GitHub')}
  const key=await aes(raw),ops=[];
  for(const c of await all('customers'))ops.push(['customers',null,c.id]);
  for(const k of await req(db.transaction('attachments').objectStore('attachments').getAllKeys()))ops.push(['attachments',null,k]);
  for(const p of remote.keys()){
    if(p.startsWith('data/customers/')){const o=JSON.parse(td.decode(await blob(p)));await openJSON({iv:fromB64(o.iv),d:fromB64(o.d)},key);ops.push(['customers',{id:o.id,iv:fromB64(o.iv),d:fromB64(o.d)}])}
    else if(p.startsWith('data/files/')){const b=await blob(p);ops.push(['attachments',{id:p.slice(11,-4),cid:td.decode(b.slice(0,36)),iv:b.slice(36,48),d:b.slice(48).buffer}])}}
  ops.push(['settings',{id:'lock',salt:fromB64(L.salt),iv:fromB64(L.iv),d:fromB64(L.d)}]);
  localStorage.cvSynced='1';await commit(ops);KEY=key;await saveCfg(SY.cfg);localStorage.cvLast=Date.now()}

window.onDataChanged=()=>{clearTimeout(SY.timer);SY.timer=setTimeout(syncNow,3000)};
addEventListener('online',()=>syncNow());
