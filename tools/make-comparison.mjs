// Build standalone interactive side-by-side HTML comparison gallery under screens/comparison_r10h.html.
// Zero external CDN requests; opens directly in any local browser.
import {readdirSync,writeFileSync,existsSync} from 'node:fs'
import {join} from 'node:path'

function listJpgs(dir){
  if(!existsSync(dir))return []
  return readdirSync(dir)
    .filter(f=>f.endsWith('.jpg')&&!f.startsWith('contact'))
    .sort()
    .map(f=>f.slice(0,-4))
}

const dayIds=listJpgs('screens/final_r10h_day')
const weathers=[
  {id:'dawn',label:'晨光',ids:listJpgs('screens/final_r10h_dawn')},
  {id:'dusk',label:'薄暮',ids:listJpgs('screens/final_r10h_dusk')},
  {id:'rain',label:'烟雨',ids:listJpgs('screens/final_r10h_rain')},
  {id:'storm',label:'夜雨',ids:listJpgs('screens/final_r10h_storm')},
]
const nightIds=listJpgs('screens/final_r10h_night')
const foliageIds=listJpgs('screens/final_r10h_foliage')
const archIds=listJpgs('screens/final_r10h_arch')

const esc=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;')

const pairCard=(id,basePath,finalPath,badge)=>`
  <article class="pair-card">
    <header><strong>${esc(id)}</strong>${badge?`<span>${esc(badge)}</span>`:''}</header>
    <div class="pair-grid">
      <figure><img loading="lazy" src="${esc(basePath)}" alt="${esc(id)} 基线" data-cap="${esc(id)} · 光庭版基线 (8276801)"><figcaption>基线 · 光庭版</figcaption></figure>
      <figure><img loading="lazy" src="${esc(finalPath)}" alt="${esc(id)} 精修" data-cap="${esc(id)} · 写实精修最终版"><figcaption>精修 · 最终版</figcaption></figure>
    </div>
  </article>`

const singleCard=(id,path,label)=>`
  <article class="single-card">
    <figure><img loading="lazy" src="${esc(path)}" alt="${esc(id)}" data-cap="${esc(label)} · ${esc(id)}"><figcaption><strong>${esc(id)}</strong><span>${esc(label)}</span></figcaption></figure>
  </article>`

const daySection=dayIds.map(id=>pairCard(id,`baseline_r10h_day/${id}.jpg`,`final_r10h_day/${id}.jpg`,'晴昼')).join('\n')
const weatherSection=weathers.flatMap(w=>w.ids.map(id=>pairCard(id,`baseline_r10h_${w.id}/${id}.jpg`,`final_r10h_${w.id}/${id}.jpg`,w.label))).join('\n')
const nightSection=nightIds.map(id=>singleCard(id,`final_r10h_night/${id}.jpg`,'夜色实机')).join('\n')
const foliageSection=foliageIds.map(id=>singleCard(id,`final_r10h_foliage/${id}.jpg`,'植被近/中/远景')).join('\n')
const archSection=archIds.map(id=>singleCard(id,`final_r10h_arch/${id}.jpg`,'建筑屋檐与年代感')).join('\n')

const weatherCount=weathers.reduce((n,w)=>n+w.ids.length,0)

const html=`<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>拙政园 3D 写实精修对照图库（R10H）</title>
<style>
  :root{--bg:#0e1215;--panel:#161c21;--line:#263038;--text:#e6ecf0;--muted:#8fa0ad;--accent:#c8a46b}
  *{box-sizing:border-box}
  body{margin:0;background:var(--bg);color:var(--text);font:14px/1.5 system-ui,-apple-system,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif}
  header.top{position:sticky;top:0;z-index:20;background:rgba(14,18,21,.94);backdrop-filter:blur(8px);border-bottom:1px solid var(--line);padding:14px 20px;display:flex;flex-wrap:wrap;align-items:center;gap:14px}
  h1{margin:0;font-size:17px;font-weight:600;letter-spacing:.03em;color:var(--accent)}
  .meta{color:var(--muted);font-size:12px}
  nav{display:flex;flex-wrap:wrap;gap:8px;margin-left:auto}
  nav button{background:var(--panel);color:var(--text);border:1px solid var(--line);border-radius:6px;padding:6px 12px;cursor:pointer;font-size:13px}
  nav button.active{background:var(--accent);color:#111;border-color:var(--accent);font-weight:600}
  main{max-width:1680px;margin:0 auto;padding:20px}
  section{display:none}
  section.active{display:block}
  .pairs{display:grid;grid-template-columns:1fr;gap:16px}
  .singles{display:grid;grid-template-columns:repeat(auto-fill,minmax(420px,1fr));gap:14px}
  .pair-card,.single-card{background:var(--panel);border:1px solid var(--line);border-radius:8px;overflow:hidden}
  .pair-card header{display:flex;justify-content:space-between;align-items:center;padding:8px 12px;border-bottom:1px solid var(--line);font-size:13px}
  .pair-card header span{color:var(--accent);font-size:12px}
  .pair-grid{display:grid;grid-template-columns:1fr 1fr;gap:2px;background:#0a0d10}
  figure{margin:0;position:relative;background:#0a0d10}
  img{display:block;width:100%;height:auto;cursor:zoom-in}
  figcaption{position:absolute;left:8px;bottom:8px;background:rgba(10,13,16,.76);color:#eef2f5;padding:2px 8px;border-radius:4px;font-size:12px;display:flex;gap:8px;align-items:center}
  figcaption span{color:var(--accent)}
  #modal{position:fixed;inset:0;z-index:50;background:rgba(0,0,0,.92);display:none;align-items:center;justify-content:center;flex-direction:column;padding:20px}
  #modal.open{display:flex}
  #modal img{max-width:96vw;max-height:86vh;width:auto;height:auto;cursor:zoom-out;border:1px solid #333}
  #modal p{margin:10px 0 0;color:#d6dee4;font-size:13px}
  @media(max-width:900px){.pair-grid{grid-template-columns:1fr}.singles{grid-template-columns:1fr}nav{margin-left:0}}
</style>
</head>
<body>
<header class="top">
  <div>
    <h1>拙政园 3D 写实精修对照图库（R10H）</h1>
    <div class="meta">基线光庭版 8276801 vs 最终版 · 昼间 ${dayIds.length} 组 · 四天候 ${weatherCount} 组 · 夜色 ${nightIds.length} 张 · 植被 ${foliageIds.length} 张 · 建筑 ${archIds.length} 张</div>
  </div>
  <nav id="tabs">
    <button class="active" data-tab="day">昼间对照 (${dayIds.length})</button>
    <button data-tab="weather">天候对照 (${weatherCount})</button>
    <button data-tab="night">夜色实机 (${nightIds.length})</button>
    <button data-tab="foliage">植被专项 (${foliageIds.length})</button>
    <button data-tab="arch">建筑屋檐 (${archIds.length})</button>
  </nav>
</header>
<main>
  <section id="day" class="active"><div class="pairs">${daySection}</div></section>
  <section id="weather"><div class="pairs">${weatherSection}</div></section>
  <section id="night"><div class="singles">${nightSection}</div></section>
  <section id="foliage"><div class="singles">${foliageSection}</div></section>
  <section id="arch"><div class="singles">${archSection}</div></section>
</main>
<div id="modal"><img id="mimg" alt=""><p id="mcap"></p></div>
<script>
const tabs=document.querySelectorAll('#tabs button'),secs=document.querySelectorAll('main section')
tabs.forEach(b=>b.addEventListener('click',()=>{
  tabs.forEach(x=>x.classList.toggle('active',x===b))
  secs.forEach(s=>s.classList.toggle('active',s.id===b.dataset.tab))
}))
const modal=document.getElementById('modal'),mimg=document.getElementById('mimg'),mcap=document.getElementById('mcap')
document.body.addEventListener('click',e=>{
  if(e.target.tagName==='IMG'&&e.target.dataset.cap){
    mimg.src=e.target.src;mcap.textContent=e.target.dataset.cap;modal.classList.add('open')
  }else if(e.target===modal||e.target===mimg)modal.classList.remove('open')
})
document.addEventListener('keydown',e=>{if(e.key==='Escape')modal.classList.remove('open')})
</script>
</body>
</html>
`

const outPath=join('screens','comparison_r10h.html')
writeFileSync(outPath,html,'utf8')
console.log(JSON.stringify({outPath,day:dayIds.length,weather:weatherCount,night:nightIds.length,foliage:foliageIds.length,arch:archIds.length,bytes:Buffer.byteLength(html)}))
