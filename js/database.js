'use strict';
const te=new TextEncoder(),td=new TextDecoder();
let db,KEY;
const req=r=>new Promise((ok,no)=>{r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});
function openDB(){const r=indexedDB.open('customer-vault',1);r.onupgradeneeded=()=>{const d=r.result;d.createObjectStore('customers',{keyPath:'id'});d.createObjectStore('attachments',{keyPath:'id'}).createIndex('cid','cid');d.createObjectStore('settings',{keyPath:'id'})};return req(r).then(d=>db=d)}
const all=s=>req(db.transaction(s).objectStore(s).getAll());
const get=(s,k)=>req(db.transaction(s).objectStore(s).get(k));
// ops: [store, record] للحفظ، [store, null, id] للحذف. كلها في معاملة واحدة
function commit(ops){return new Promise((ok,no)=>{const t=db.transaction(['customers','attachments','settings'],'readwrite');t.oncomplete=()=>{ok();window.onDataChanged?.()};t.onabort=()=>no(t.error||Error('فشل الحفظ'));for(const[s,v,k]of ops)v?t.objectStore(s).put(v):t.objectStore(s).delete(k)})}
async function seal(bytes,key=KEY){const iv=crypto.getRandomValues(new Uint8Array(12));return{iv,d:await crypto.subtle.encrypt({name:'AES-GCM',iv},key,bytes)}}
const unseal=(r,key=KEY)=>crypto.subtle.decrypt({name:'AES-GCM',iv:r.iv},key,r.d);
const aes=raw=>crypto.subtle.importKey('raw',raw,'AES-GCM',false,['encrypt','decrypt']);
async function passKey(pass,salt){const b=await crypto.subtle.importKey('raw',te.encode(pass),'PBKDF2',false,['deriveKey']);return crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:600000,hash:'SHA-256'},b,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])}
async function makeLock(pass,raw){const salt=crypto.getRandomValues(new Uint8Array(16));return{id:'lock',salt,...await seal(raw,await passKey(pass,salt))}}
const openLock=async(l,pass)=>unseal(l,await passKey(pass,l.salt));
const sealJSON=async(o,key)=>seal(te.encode(JSON.stringify(o)),key);
const openJSON=async(r,key)=>JSON.parse(td.decode(await unseal(r,key)));
// مرفق: [طول الوصف 4 بايت][وصف JSON][محتوى الملف] ثم تشفير الكل
async function sealFile(f){const m=te.encode(JSON.stringify({name:f.name,type:f.type,size:f.size})),n=new Uint8Array(4);new DataView(n.buffer).setUint32(0,m.length);return seal(await new Blob([n,m,f]).arrayBuffer())}
async function openFile(r){const b=await unseal(r),n=new DataView(b).getUint32(0),m=JSON.parse(td.decode(b.slice(4,4+n)));return{...m,id:r.id,blob:new Blob([b.slice(4+n)],{type:m.type})}}
