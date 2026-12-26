// Card Image Fixer without the app: the real panel.js and main.cjs, with a small
// stand-in for the page, SillyTavern and the network. Used by
// card-image-fixer-panel.test.mjs.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import vm from 'node:vm'; import { createRequire } from 'node:module'; import { pathToFileURL } from 'node:url';
const require = createRequire(import.meta.url);
const REPO=path.resolve(import.meta.dirname,'../..');
export const DIR=process.env.CIF_DIR||REPO+'/addons/card-image-fixer';
export const png=require(DIR+'/png.cjs');
const {openJournal}=await import(pathToFileURL(REPO+'/changes.js').href);
export const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const BASE=fs.mkdtempSync(path.join(process.env.ST_RUNS&&fs.existsSync(process.env.ST_RUNS)?process.env.ST_RUNS:os.tmpdir(),'cif-panel-'));
process.on('exit',()=>fs.rmSync(BASE,{recursive:true,force:true}));
export const net=[]; let imgPng;
globalThis.fetch=async(u,i)=>{net.push(String(u)); return new Response(imgPng,{status:200,headers:{'content-type':'image/png'}})};
const crcT=[...Array(256)].map((_,n)=>{let c=n;for(let k=0;k<8;k++)c=c&1?0xedb88320^(c>>>1):c>>>1;return c>>>0});
const crc=b=>{let c=~0>>>0;for(const x of b)c=(crcT[(c^x)&255]^(c>>>8))>>>0;return(~c)>>>0};
const chunk=(t,d)=>{const b=Buffer.concat([Buffer.from(t,'latin1'),d]);const l=Buffer.alloc(4);l.writeUInt32BE(d.length);const c=Buffer.alloc(4);c.writeUInt32BE(crc(b));return Buffer.concat([l,b,c])};
const noisy=s=>(x,y)=>[(x*41+y*83+s*7)&255,(x*y+s*31)&255,(x*13^y*7^s)&255,255];
imgPng=png.makeTestPng(200,300,noisy(99));
export const good=s=>png.makeTestPng(200,300,noisy(s)); const blank=()=>png.makeTestPng(200,300,()=>[9,9,9,255]);
export const wrap=(buf,card)=>{const i=buf.lastIndexOf(Buffer.from('IEND'))-4;const d=Buffer.concat([Buffer.from('chara\0','latin1'),Buffer.from(Buffer.from(JSON.stringify({spec:'chara_card_v2',spec_version:'2.0',data:card})).toString('base64'),'latin1')]);return Buffer.concat([buf.subarray(0,i),chunk('tEXt',d),buf.subarray(i)])};
export function makeRoot(name,cards){const r=path.join(BASE,name);fs.rmSync(r,{recursive:true,force:true});const c=path.join(r,'data/default-user/characters');fs.mkdirSync(c,{recursive:true});fs.writeFileSync(path.join(r,'server.js'),'');fs.writeFileSync(path.join(r,'package.json'),'{"name":"sillytavern","version":"1.0.0"}');
 let n=1;for(const [f,o] of Object.entries(cards)){n++;fs.writeFileSync(path.join(c,f),wrap(o.broken?blank():good(n),{name:f.replace('.png',''),description:'silver hair, red eyes, knight',first_mes:o.text||'hi',tags:['knight']}));}
 return {root:r,chars:c};}
export function world({root,older=false,windows=1,pageMs=5}={}){
 const st={root}; const store={}; const H={},PH={},EV={}; let ctxItem,menu; const opened=[]; const log=[]; const calls=[];
 const panels=new Map(); // window -> panel
 const addonDir=path.join(BASE,'addon-'+Math.random().toString(36).slice(2)); fs.mkdirSync(addonDir,{recursive:true});
 const w={st,store,H,PH,log,calls,panels,front:0,delay:{},override:{},uploads:[],toasts:[],journal:openJournal(addonDir)};
 const charsOf=()=>path.join(st.root,'data/default-user/characters');
 w.runPage=async code=>{const id=/runJob\("([^"]+)"/.exec(code)?.[1]; if(!id)return; if(w.pageHook)return w.pageHook(id); const url='http://127.0.0.1:8000/'; const job=await PH['job-pull']({url},id); if(!job?.claimed)return; await sleep(pageMs);
  if(job.kind==='upload-avatar'){const f=path.join(charsOf(),job.avatarKey);const card=png.extractCardJson(fs.readFileSync(f));fs.writeFileSync(f,wrap(Buffer.from(job.pngBase64,'base64'),{name:card.name,description:card.description,first_mes:card.first_mes,tags:card.tags}));w.uploads.push(job.avatarKey);} await PH['job-done']({url},id,{ok:true});};
 const api={storage:{get:(k,d)=>k in store?structuredClone(store[k]):d,set:(k,v)=>{store[k]=structuredClone(v)}},log:m=>log.push(m),
  sillytavern:{folder:()=>st.root,url:()=>'http://127.0.0.1:8000/',info:()=>({running:true}),page:async()=>({}),request:async(m,p,b)=>{const f=path.join(charsOf(),b.avatar_url||b.avatar); if(p.endsWith('/get')){const c=png.extractCardJson(fs.readFileSync(f));return{data:c.raw?.data||c}} const c=png.extractCardJson(fs.readFileSync(f)); const d={name:c.name,description:c.description,first_mes:c.first_mes,tags:c.tags,...(b.data||{})}; fs.writeFileSync(f,wrap(good(5),d));return{}}},
  pages:{count:()=>1,run:c=>w.runPage(c),handle:(c,f)=>PH[c]=f,addScript(){}},
  contextMenu:{add:i=>ctxItem=i},menu:{add:i=>menu=i},changes:w.journal,on:(e,f)=>(EV[e]=f,()=>{}),
  sidepanel:{handle:(c,f)=>H[c]=f,send:m=>{for(const p of panels.values())p.post(JSON.parse(JSON.stringify(m)))},onOpen:f=>(w.onOpen=f,()=>{})}};
 if(!older)api.sidepanel.open=()=>{if(!panels.has(w.front))w.openPanel(w.front);return true};
 w.openPanel=(win=0)=>{const p=panel(w);panels.set(win,p);p.start();return p};
 w.rightClick=f=>{const u='http://127.0.0.1:8000/thumbnail?type=avatar&file='+encodeURIComponent(f);return ctxItem.click({srcURL:u,page:{run:c=>w.toasts.push(c)}})};
 w.menu=()=>menu.click(); w.emit=(e,a)=>EV[e](a);
 require(DIR+'/main.cjs').activate(api); return w;}
// ---- small DOM
function panel(w){
 const mk=(tag='div')=>{const L={};let txt='';const e={tag,children:[],hidden:false,disabled:false,style:{},dataset:{},className:'',title:'',options:null,
  classList:{s:new Set(),toggle(c,on){on===undefined?(this.s.has(c)?this.s.delete(c):this.s.add(c)):on?this.s.add(c):this.s.delete(c)},add(c){this.s.add(c)},remove(c){this.s.delete(c)}},
  appendChild(c){e.children.push(c);if(tag==='select'&&e._v===undefined)e._v=c.value;return c},addEventListener(n,f){(L[n]??=[]).push(f)},fire(n,ev={}){return Promise.all((L[n]||[]).map(f=>f({preventDefault(){},...ev})))},click(){if(!e.disabled)return e.fire('click')},
  removeAttribute(a){delete e[a]},focus(){},setPointerCapture(){},releasePointerCapture(){},querySelectorAll(){return e.children.flatMap(c=>c.children).filter(c=>c.type==='checkbox')},
  getContext:()=>new Proxy({},{get:()=>()=>{},set:()=>true}),toDataURL:()=>'data:image/png;base64,'+good(w.pic??77).toString('base64')};
  Object.defineProperty(e,'textContent',{get:()=>txt+e.children.map(c=>c.textContent).join(''),set(v){txt=String(v);e.children=[];if(tag==='select')e._v=undefined}});
  Object.defineProperty(e,'value',{get:()=>e._v??'',set(v){e._v=tag==='select'&&e.isPicker?(e.children.some(o=>o.value===v)?v:''):String(v)}});return e};
 const ids={}; const html=fs.readFileSync(DIR+'/panel.html','utf8'); for(const m of html.matchAll(/<(\w+)([^>]*\bid="([^"]+)"[^>]*)>/g)){const e=mk(m[1]);e.hidden=/\shidden(\s|$|>)/.test(m[2]+' ');e.checked=/\schecked/.test(m[2]);ids[m[3]]=e} ids.cardPicker.isPicker=true;
 let ready=false;const early=[];let on=null;const errors=[];
 const p={ids,errors,sent:[],post(m){setTimeout(()=>{if(!on)early.push(m);else on(m)},1)}};
 const win={addEventListener(n,f){(p.win??={})[n]=f},desktopPanel:{onMessage(f){on=f;for(const m of early.splice(0))f(m)},invoke:async(c,...a)=>{p.sent.push([c,a[0]]);await sleep(2);a=JSON.parse(JSON.stringify(a));let r=w.override[c]?await w.override[c](...a):await w.H[c](...a);const d=w.delay[c];if(d)await sleep(typeof d==='function'?d(...a):d);await sleep(1);return r===undefined?undefined:JSON.parse(JSON.stringify(r))}}};
 class Img{set src(v){this.s=v;setTimeout(()=>{this.naturalWidth=200;this.naturalHeight=300;this.onload()},5)}get src(){return this.s}}
 class FR{readAsDataURL(){setTimeout(()=>{this.result='data:image/png;base64,AA';this.onload()},5)}}
 p.start=()=>{setTimeout(()=>{vm.runInNewContext(fs.readFileSync(DIR+'/panel.js','utf8'),{document:{getElementById:i=>ids[i],createElement:mk},window:win,Image:Img,FileReader:FR,console,setTimeout,Date});setTimeout(()=>w.onOpen(),10)},40)};
 p.show=()=>({tab:['tabBroken','tabAll','tabLinks'].find(t=>ids[t].classList.s.has('active')),empty:ids.emptyState.hidden?null:ids.emptyTitle.textContent,bar:!ids.cardBar.hidden,name:ids.curCardName.textContent,queue:ids.queueRow.hidden?null:ids.queuePos.textContent,search:!ids.queryBox.hidden,crop:ids.cropModal.hidden?null:ids.cropTitle.textContent,linkModal:!ids.linkSearchModal.hidden,notice:ids.noticeBar.hidden?null:ids.noticeBar.textContent,skipDisabled:ids.btnSkip.disabled,tiles:ids.grid.children.length,scanProg:ids.scanProg.hidden?null:ids.scanProgText.textContent,undo:ids.undoCount.textContent});
 return p;}
export const hashes=c=>Object.fromEntries(fs.readdirSync(c).map(f=>[f,require('crypto').createHash('sha1').update(fs.readFileSync(path.join(c,f))).digest('hex').slice(0,8)]));
export const FAKE_RESULTS=async()=>({ok:true,results:[{id:'1',sourceLabel:'S',title:'t',thumbUrl:'https://x.example/t.png',imageUrl:'https://x.example/i.png',pageUrl:'https://x.example/p'}],bySource:{},totalMs:1});
