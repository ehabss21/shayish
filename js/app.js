'use strict';
const $=s=>document.querySelector(s),app=$('#app'),dlg=$('#dlg');
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const F=[['name','الاسم الكامل'],['phone','رقم الهاتف'],['phone2','رقم إضافي'],['total','المبلغ المطلوب'],['paid','المبلغ المدفوع'],['address','العنوان'],['notes','الملاحظات']];
const num=v=>+norm(v??'').replace(/٫/g,'.').replace(/[,٬\s]/g,'');
const rest=c=>Math.round((num(c.total)-num(c.paid))*100)/100;
let list=[],lockMin=+(localStorage.cvLock||5),last=Date.now(),urls=[];
const norm=s=>String(s).toLowerCase().replace(/[\u064B-\u065F\u0640]/g,'').replace(/[أإآ]/g,'ا').replace(/ة/g,'ه').replace(/ى/g,'ي').replace(/[٠-٩]/g,d=>d.charCodeAt(0)-1632);
const kb=n=>n>1048576?(n/1048576).toFixed(1)+' MB':Math.ceil(n/1024)+' KB';
const date=t=>new Date(t).toLocaleDateString('ar-EG-u-nu-latn');
const url=b=>{const u=URL.createObjectURL(b);urls.push(u);return u};
const fail=e=>{console.error(e);toast(e?.name==='QuotaExceededError'?'مساحة التخزين ممتلئة':e?.message||'حدث خطأ')};
const busy=(btn,fn)=>async e=>{e?.preventDefault();btn.disabled=true;try{await fn()}catch(x){fail(x)}btn.disabled=false};
function page(html){urls.forEach(URL.revokeObjectURL);urls=[];app.innerHTML=html;scrollTo(0,0)}

async function auth(){let lock=await get('settings','lock');
if(!lock&&typeof PRESET_PASSWORD==='string'&&PRESET_PASSWORD.length>=8){await commit([['settings',await makeLock(PRESET_PASSWORD,crypto.getRandomValues(new Uint8Array(32)))]]);lock=await get('settings','lock')}
page(`<form class="box"><img src="assets/icons/180.png" width="88" alt=""><h1>شايش نورس</h1>
<input class="sr" name="username" value="شايش نورس" autocomplete="username" tabindex="-1" aria-hidden="true">
<input type="password" id="p" name="password" autocomplete="${lock?'current-password':'new-password'}" placeholder="كلمة المرور" minlength="8" required>
${lock?'':'<input type="password" id="p2" name="confirm" autocomplete="new-password" placeholder="تأكيد كلمة المرور" required><p>إذا نسيت كلمة المرور فلا يمكن استرجاع البيانات.</p>'}
<button class="main">${lock?'فتح':'إنشاء الخزنة'}</button></form>`);
const b=$('button');$('form').onsubmit=busy(b,async()=>{const p=$('#p').value;let raw;
if(lock){try{raw=await openLock(lock,p)}catch{throw Error('كلمة المرور غير صحيحة')}}
else{if(p!==$('#p2').value)throw Error('كلمتا المرور غير متطابقتين');raw=crypto.getRandomValues(new Uint8Array(32));await commit([['settings',await makeLock(p,raw)]])}
KEY=await aes(raw);last=Date.now();await load();await loadCfg();home();syncNow()})}
async function load(){list=await Promise.all((await all('customers')).map(async r=>({...await openJSON(r),id:r.id})));list.sort((a,b)=>b.created-a.created)}

const sum=()=>list.reduce((a,c)=>a+Math.max(0,rest(c)||0),0);
const hue=n=>[...n].reduce((a,ch)=>a+ch.charCodeAt(0),0)%360;
const bar=c=>{const t=num(c.total);return t>0?`<span class="bar"><span style="width:${Math.min(100,Math.round(num(c.paid)/t*100))}%"></span></span>`:''};
const card=c=>{const t=num(c.total),r=rest(c)||0;return `<li><button class="card" data-id="${c.id}"><i class="av" style="--h:${hue(c.name)}">${esc([...c.name][0])}</i><b>${esc(c.name)}</b><em class="st ${r>0?'owe':'paid'}">${t>0?(r>0?'متبقي '+r:'مسدّد'):''}</em><span class="sub">${[c.phone,c.code].filter(Boolean).map(x=>`<bdi>${esc(x)}</bdi>`).join(' · ')}</span>${bar(c)}</button></li>`};
function ask(m,inp){return new Promise(ok=>{const d=document.createElement('dialog');d.className='ask';d.innerHTML='<p></p>'+(inp?'<input '+(inp==='password'?'type="password"':'inputmode="decimal"')+' dir="ltr">':'')+'<nav><button class="main">موافق</button><button>إلغاء</button></nav>';d.querySelector('p').textContent=m;document.body.append(d);const i=d.querySelector('input'),b=d.querySelectorAll('button'),end=v=>{d.close();d.remove();ok(v)};b[0].onclick=()=>end(inp?i.value:true);b[1].onclick=d.oncancel=()=>end(inp?null:false);d.showModal();i?.focus()})}
function toast(m){const t=document.createElement('div');t.className='toast';t.textContent=m;document.body.append(t);setTimeout(()=>t.remove(),3500)}
function home(){let mode='new';const T={new:'آخر المضافين',all:'جميع الزبائن',owe:'عليهم مبلغ',paid:'مسدّد'};
page(`<header><h1>شايش نورس</h1><button class="ghost" id="bk">النسخ الاحتياطي</button><button class="ghost" id="set">الإعدادات</button></header>
<div class="stats"><div class="stat"><span>الزبائن</span><b>${list.length}</b></div><div class="stat"><span>إجمالي المتبقي</span><b class="owe">${sum()}</b></div></div>
<input type="search" id="q" placeholder="ابحث بالاسم أو رقم الهاتف" autocomplete="off">
<div class="chips">${Object.entries(T).map(([k,l])=>`<button data-m="${k}">${l}</button>`).join('')}</div><h2 id="t"></h2><p class="sub" id="sy"></p><ul id="res"></ul><button class="main fab" id="add">+ زبون جديد</button>`);
const show=()=>{const words=norm($('#q').value).split(/\s+/).filter(Boolean);
let r=list.filter(c=>{const h=norm([c.code,...F.map(f=>c[f[0]])].join(' '));return words.every(w=>h.includes(w))});
if(words.length)r.sort((a,b)=>norm(b.name).startsWith(words[0])-norm(a.name).startsWith(words[0]));
else{if(mode==='owe')r=r.filter(c=>rest(c)>0);if(mode==='paid')r=r.filter(c=>num(c.total)>0&&rest(c)<=0);if(mode==='new')r=r.slice(0,6);else r.sort((a,b)=>a.name.localeCompare(b.name,'ar'))}
document.querySelectorAll('.chips button').forEach(b=>b.classList.toggle('on',b.dataset.m===mode&&!words.length));
$('#t').textContent=`${words.length?'النتائج':T[mode]} (${r.length})`;
$('#res').innerHTML=r.map(card).join('')||`<li class="empty">${words.length?'لا توجد نتائج. امسح البحث أو أضف زبوناً.':mode==='owe'||mode==='paid'?'لا يوجد زبائن في هذا القسم.':'لا يوجد زبائن بعد. ابدأ بإضافة أول زبون.'}</li>`};
$('#q').oninput=show;$('.chips').onclick=e=>{const b=e.target.closest('[data-m]');if(b){mode=b.dataset.m;$('#q').value='';show()}};
$('#res').onclick=e=>{const b=e.target.closest('[data-id]');if(b)view(b.dataset.id).catch(fail)};
if(typeof syStatus==='function')syStatus(SY.state,SY.msg);$('#add').onclick=()=>edit();$('#bk').onclick=backup;$('#set').onclick=settings;show()}

function edit(c={}){page(`<header><button id="back">رجوع</button><h1>${c.id?'تعديل الملف':'زبون جديد'}</h1></header><form class="box wide">
${F.map(([k,l])=>`<label>${l}${k==='notes'?`<textarea id="${k}" rows="4">${esc(c[k]??'')}</textarea>`:`<input id="${k}" dir="auto" value="${esc(c[k]??'')}" ${k==='name'?'required':''} ${k.startsWith('phone')?'inputmode="tel"':k==='total'||k==='paid'?'inputmode="decimal"':''}>`}</label>`).join('')}
<label>المبلغ المتبقي<input id="rest" readonly></label><label>إضافة مرفقات<input type="file" id="files" multiple></label><button class="main">حفظ</button></form>`);
const calc=()=>{const r=rest({total:$('#total').value,paid:$('#paid').value});$('#rest').value=Number.isFinite(r)?r:''};$('#total').oninput=$('#paid').oninput=calc;calc();
$('#back').onclick=()=>c.id?view(c.id).catch(fail):home();
$('form').onsubmit=busy($('form .main'),async()=>{const now=Date.now(),id=c.id||crypto.randomUUID();
const o={code:c.code||nextCode(),created:c.created||now,updated:now};F.forEach(([k])=>o[k]=$('#'+k).value.trim());
if(!o.name)throw Error('الاسم مطلوب');
for(const k of ['total','paid']){const n=num(o[k]);if(!Number.isFinite(n)||n<0)throw Error('اكتب المبلغ بالأرقام فقط');o[k]=n}
if(o.paid>o.total&&!await ask('المبلغ المدفوع أكبر من المطلوب. هل تريد الحفظ؟'))return;
const dup=list.find(x=>x.id!==id&&o.phone&&x.phone===o.phone);
if(dup&&!await ask(`يوجد ملف بنفس رقم الهاتف: ${dup.name}. هل تريد الحفظ؟`))return;
const ops=[['customers',{id,...await sealJSON(o)}]];
for(const f of $('#files').files)ops.push(['attachments',{id:crypto.randomUUID(),cid:id,...await sealFile(f)}]);
await commit(ops);await load();await view(id)})}
const nextCode=(extra=[])=>'CV-'+String(Math.max(0,...[...list,...extra].map(c=>+c.code.slice(3)))+1).padStart(4,'0');
const filesOf=id=>req(db.transaction('attachments').objectStore('attachments').index('cid').getAll(id));

async function view(id){const c=list.find(x=>x.id===id),files=[];for(const r of await filesOf(id))files.push(await openFile(r));
const t=num(c.total),r=rest(c)||0;
page(`<header><button id="back">رجوع</button><h1>${esc(c.name)}</h1><button id="ed">تعديل</button></header>
<section class="money"><div class="fig"><div><span>المطلوب</span><b>${t||0}</b></div><div><span>المدفوع</span><b class="paid">${num(c.paid)||0}</b></div><div><span>المتبقي</span><b class="${r>0?'owe':'paid'}">${r}</b></div></div>${bar(c)}<button class="main" id="pay">تسجيل دفعة</button></section>
<dl>${[['code','الرقم التعريفي'],['phone','رقم الهاتف'],['phone2','رقم إضافي'],['address','العنوان'],['notes','الملاحظات']].map(([k,l])=>`<dt>${l}</dt><dd dir="auto">${esc(c[k]??'')||'غير مسجل'}</dd>`).join('')}<dt>تاريخ الإنشاء</dt><dd>${date(c.created)}</dd><dt>آخر تعديل</dt><dd>${date(c.updated)}</dd></dl>
<h2>المرفقات (${files.length})</h2><ul class="files">${files.map((f,i)=>`<li><button data-o="${i}">${f.type.startsWith('image/')?`<img src="${url(f.blob)}" alt="">`:''}<b dir="auto">${esc(f.name)}</b><span>${kb(f.size)}</span></button><button class="danger" data-x="${f.id}">حذف المرفق</button></li>`).join('')}</ul>
<p></p><button class="danger" id="del">حذف الزبون</button>`);
$('#back').onclick=home;$('#ed').onclick=()=>edit(c);
$('#pay').onclick=async()=>{try{const v=await ask('المبلغ المدفوع الآن',true);if(v===null)return;const n=num(v);if(!(n>0))throw Error('اكتب مبلغاً صحيحاً');if(t>0&&n>r&&!await ask('المبلغ أكبر من المتبقي. هل تريد التسجيل؟'))return;
const o={...c,paid:Math.round((num(c.paid)+n)*100)/100,updated:Date.now()};delete o.id;await commit([['customers',{id,...await sealJSON(o)}]]);await load();toast('تم تسجيل الدفعة');await view(id)}catch(x){fail(x)}};
$('.files').onclick=async e=>{const b=e.target.closest('button');if(!b)return;try{if(b.dataset.o)showFile(files[b.dataset.o]);else if(b.dataset.x&&await ask('حذف هذا المرفق؟')){await commit([['attachments',null,b.dataset.x]]);await view(id)}}catch(x){fail(x)}};
$('#del').onclick=async()=>{if(!await ask(`حذف ${c.name} وجميع مرفقاته نهائياً؟`))return;try{await commit([['customers',null,id],...(await filesOf(id)).map(r=>['attachments',null,r.id])]);await load();home()}catch(x){fail(x)}}}

function showFile({name,blob,type=blob.type}){const u=url(blob),file=new File([blob],name,{type});
dlg.innerHTML=`<h2 dir="auto">${esc(name)}</h2>${type.startsWith('image/')?`<img src="${u}" alt="">`:''}
<nav><a href="${u}" target="_blank">فتح</a><a href="${u}" download="${esc(name)}">تنزيل</a><button id="share">مشاركة أو حفظ في الملفات</button><button id="x">إغلاق</button></nav>`;
dlg.showModal();$('#x').onclick=()=>dlg.close();
$('#share').hidden=!navigator.canShare?.({files:[file]});$('#share').onclick=()=>navigator.share({files:[file]}).catch(()=>{})}

const b64=b=>new Promise(ok=>{const r=new FileReader();r.onload=()=>ok(r.result.split(',')[1]);r.readAsDataURL(new Blob([b]))});
const unb64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
function backup(){page(`<header><button id="back">رجوع</button><h1>النسخ الاحتياطي</h1></header>
<div class="box wide"><p>النسخة ملف واحد مشفّر يحتوي البيانات والمرفقات، ويُفتح بكلمة مرور الخزنة وقت إنشائه.</p><button class="main" id="ex">إنشاء نسخة احتياطية</button>
<h2>استعادة</h2><input type="file" id="f"><input type="password" id="p" placeholder="كلمة مرور النسخة"><button id="im">فحص واستعادة</button></div>`);
$('#back').onclick=home;
$('#ex').onclick=busy($('#ex'),async()=>{const l=await get('settings','lock'),cs=await all('customers'),as=await all('attachments');
const out=[JSON.stringify({app:'cvault',v:1,count:cs.length+as.length,salt:await b64(l.salt),iv:await b64(l.iv),d:await b64(l.d)})+'\n'];
for(const[s,rows]of[['c',cs],['a',as]])for(const r of rows)out.push(JSON.stringify({s,id:r.id,cid:r.cid,iv:await b64(r.iv),d:await b64(r.d)})+'\n');
showFile({name:`شايش-نورس-${new Date().toISOString().slice(0,10)}.cvault`,blob:new Blob(out,{type:'text/plain'})})});
$('#im').onclick=busy($('#im'),async()=>{const file=$('#f').files[0];if(!file)throw Error('اختر ملف النسخة');
const lines=(await file.text()).trim().split('\n');let h,rows,key;
try{h=JSON.parse(lines.shift());rows=lines.map(JSON.parse)}catch{throw Error('الملف تالف')}
if(h.app!=='cvault'||h.count!==rows.length)throw Error('الملف ناقص أو ليس نسخة احتياطية');
const dec=r=>({iv:unb64(r.iv),d:unb64(r.d)});
try{key=await aes(await openLock({salt:unb64(h.salt),...dec(h)},$('#p').value))}catch{throw Error('كلمة مرور النسخة غير صحيحة')}
const cur=new Set(list.map(c=>c.id)),ids=new Set(list.filter(c=>c.phone).map(c=>c.name+'|'+c.phone));
const over=rows.some(r=>r.s==='c'&&cur.has(r.id))&&await ask('توجد سجلات موجودة مسبقاً. موافق = استبدالها بمحتوى النسخة. إلغاء = تخطيها.');
const ops=[],take=new Set(),added=[];let skip=0;
for(const r of rows.filter(r=>r.s==='c')){const o=await openJSON(dec(r),key);
if(cur.has(r.id)?!over:ids.has(o.name+'|'+o.phone)){skip++;continue}
if([...list,...added].some(x=>x.code===o.code&&x.id!==r.id))o.code=nextCode(added);
added.push({...o,id:r.id});take.add(r.id);ops.push(['customers',{id:r.id,...await sealJSON(o)}])}
for(const r of rows.filter(r=>r.s==='a')){const plain=await unseal(dec(r),key);if(take.has(r.cid))ops.push(['attachments',{id:r.id,cid:r.cid,...await seal(plain)}])}
if(!await ask(`سيتم استعادة ${take.size} وتخطي ${skip}. متابعة؟`))return;
for(const id of take)for(const a of await filesOf(id))ops.unshift(['attachments',null,a.id]);
await commit(ops);await load();toast('تمت الاستعادة');home()})}

async function settings(){const e=await navigator.storage?.estimate?.();
page(`<header><button id="back">رجوع</button><h1>الإعدادات</h1></header><form class="box wide">
<label>القفل التلقائي بعد (دقائق)<input type="number" id="m" min="1" max="60" value="${lockMin}"></label>
<label>كلمة المرور الحالية<input type="password" id="old"></label><label>كلمة مرور جديدة (اختياري)<input type="password" id="new" minlength="8"></label>
<button class="main">حفظ</button><p>${e?`التخزين المستخدم: ${kb(e.usage)} من ${kb(e.quota)}`:''}</p><button type="button" id="lk">قفل الآن</button></form>
<h2>المزامنة مع GitHub</h2><div class="box wide"><p>ترفع نسخة مشفّرة من بياناتك إلى مستودع GitHub <b>خاص</b> تلقائياً بعد كل تعديل. التفاصيل في README.</p>
<label>المستودع (owner/name)<input id="repo" dir="ltr" value="${esc(SY.cfg?.repo)}" placeholder="username/shayish-data"></label>
<label>الرمز (Token)<input id="tok" type="password" dir="ltr" placeholder="${SY.cfg?'محفوظ، اتركه فارغاً للإبقاء عليه':'github_pat_…'}"></label>
<button class="main" id="gsave">حفظ ومزامنة</button><button id="gnow">مزامنة الآن</button><button id="grest">استعادة من GitHub</button><button class="danger" id="goff">إيقاف المزامنة</button><p id="gst"></p></div>`);
$('#back').onclick=home;$('#lk').onclick=()=>location.reload();syStatus(SY.state,SY.msg);
const run=async()=>{await syncNow();if(SY.state==='err'||SY.state==='off')throw Error(SY.msg||'المزامنة غير متاحة الآن')};
$('#gsave').onclick=busy($('#gsave'),async()=>{const repo=$('#repo').value.trim().replace(/^https?:\/\/github\.com\//,'').replace(/\.git$/,'').replace(/\/$/,''),token=$('#tok').value.trim()||SY.cfg?.token;
 if(!/^[\w.-]+\/[\w.-]+$/.test(repo)||!token)throw Error('اكتب اسم المستودع بصيغة owner/name والرمز');
 await saveCfg({repo,token});await run();toast('تمت المزامنة');settings()});
$('#gnow').onclick=busy($('#gnow'),async()=>{if(!SY.cfg)throw Error('احفظ المستودع والرمز أولاً');await run();toast('تمت المزامنة')});
$('#grest').onclick=busy($('#grest'),async()=>{if(!SY.cfg)throw Error('احفظ المستودع والرمز أولاً');const p=await ask('كلمة مرور الخزنة المحفوظة على GitHub',"password");if(!p)return;
 if(!await ask('سيتم استبدال كل بيانات هذا الجهاز ببيانات GitHub. متابعة؟'))return;await restoreRemote(p);await load();toast('تمت الاستعادة');home()});
$('#goff').onclick=busy($('#goff'),async()=>{if(!await ask('إيقاف المزامنة؟ تبقى البيانات على GitHub وعلى الجهاز.'))return;await saveCfg(null);syStatus('idle');settings()});
$('form').onsubmit=busy($('form .main'),async()=>{lockMin=Math.max(1,+$('#m').value||5);localStorage.cvLock=lockMin;
if($('#new').value){let raw;try{raw=await openLock(await get('settings','lock'),$('#old').value)}catch{throw Error('كلمة المرور الحالية غير صحيحة')}await commit([['settings',await makeLock($('#new').value,raw)]])}
toast('تم الحفظ');home()})}

const idle=()=>{if(KEY&&Date.now()-last>lockMin*60000)location.reload()};
setInterval(idle,10000);document.addEventListener('visibilitychange',idle);
['pointerdown','keydown','input'].forEach(n=>addEventListener(n,()=>{idle();last=Date.now()},true));
navigator.serviceWorker?.register('service-worker.js');navigator.storage?.persist?.();
openDB().then(auth).catch(fail);
