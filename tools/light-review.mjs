// Build the engineering appendix from measured results and verify the
// relationship between the published files and their source renders.
import {createReadStream,readFileSync,writeFileSync,statSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {sites} from '../src/plan.js'
import {shots} from './film-shots.mjs'
import {keys} from './book-scenes.mjs'
import assert from 'node:assert/strict'

const json=file=>JSON.parse(readFileSync('screens/'+file+'.json'))
const log=name=>json(name+'/report')
const sha=file=>createHash('sha256').update(readFileSync(file)).digest('hex')
const pct=x=>(100*x).toFixed(3)+'%'
const count=n=>n.toLocaleString('en-US')
const file='拙政园漫游-光庭版',book='拙政园漫游-光庭对照.html'
const mb=file=>(statSync(file).size/1e6).toFixed(1)
const root='screens/reel22/'
const movie=json('reel22/playback'),film=log('reel22'),plan=json('reel22/timeline')
const tones=json('reel22/audio')
const reshoot=log('finalShotsH'),recheck=log('final48H')
assert.deepEqual(reshoot.faults,[])
assert.deepEqual(recheck.faults,[])
assert.deepEqual(recheck.blocked,[])
assert.equal(recheck.report.length,48)
assert(recheck.report.every(r=>Math.abs(r.camera.eye-1.65)<1e-6))
assert.deepEqual(json('finalShotsH/timeline').items.map(r=>r.shot),shots)
assert.equal(reshoot.scenes.length,shots.length)
assert.equal(reshoot.frames,7*shots.length)
const compact=json('reel22/playback-compact'),entry=log('entry22')
assert.deepEqual(entry.faults,[])
assert.equal(entry.results.length,6)
assert(entry.results.every(r=>r.meanError<18&&r.web.error===0&&r.offline.error===0))
assert.deepEqual(compact.errors,[])
assert.equal(compact.frames,movie.frames)
assert.equal(compact.samples.length,movie.samples.length)
assert.equal(compact.size,statSync(file+'-720p.mp4').size)
assert.equal(compact.w*2,movie.w)
assert.equal(compact.h*2,movie.h)
assert(Math.abs(compact.duration-movie.duration)<.06)
assert.equal(readFileSync('拙政园漫游-景名导览.srt','utf8').split(' --> ').length,shots.length+1)
for(const name of ['day','rain']){
  const corners=log('corner22'+name)
  assert.deepEqual(corners.faults,[])
  assert(corners.poses.some(p=>p.index===16&&p.sequence.length===6))
}
const audit=log('eye22G'),runs=log('suite22G')
const verge=json('verge')
const local=log('estate-offline'),release=log('estate-release'),survey=log('estate-test')
const data=json('distribution'),glass=json('window-probes'),pond=json('pond22/waterline')
const borrowed=log('borrowed16'),perf=log('perf22final'),journal=json('journal-audit/test')
const merged=json('estateGISet8/ensemble')
const fields=Object.fromEntries(Object.entries(merged.fields).map(([k,rows])=>{
  assert.equal(rows.length,9)
  assert(rows.every(row=>row.sourceCount===8))
  return [k,pct(Math.sqrt(rows.reduce((v,row)=>v+row.halfToCombinedRms**2,0)/rows.length))]
}))
assert.deepEqual(film.faults,[])
assert.deepEqual(movie.errors,[])
assert.equal(movie.frames,plan.frames)
assert.equal(movie.size,statSync(file+'.mp4').size)
assert.deepEqual(plan.items.map(r=>r.shot),shots)
assert.equal(movie.samples.length,3*shots.length)
assert.equal(tones.length,shots.length)
assert.equal(film.frames,film.scenes.reduce((s,row)=>s+row.logs.length,0))
assert.equal(statSync(root+'garden.mp4').size,movie.size)
assert(audit.ok&&audit.parity.ok&&!audit.failures.length)
assert(runs.length>=22&&runs.every(r=>r.code===0))
assert(!verge.bad&&verge.mismatch<1e-6&&verge.floating===0)
assert.equal(local.bytes,statSync(file+'.html').size)
assert(local.ok&&local.runs.length===2)
for(const r of local.runs){
  assert(!r.faults.length&&!r.external.length&&r.ok)
  assert.equal(r.weather.length,6)
  assert.equal(r.places.length,sites.length)
}
for(const record of [survey,release,borrowed,perf,journal])assert.deepEqual(record.faults,[])
assert(survey.routes.ok&&survey.routes.routes===2*sites.length*(sites.length+1))
assert(journal.results.every(r=>r.pairs===keys.length))
assert(readFileSync(book).equals(readFileSync('dist/journal.html')))
assert.deepEqual(release.results.map(s=>s.splat),[0,0,1])
assert.equal(pond.unclosed,0)
assert.equal(borrowed.shift.count,0)
for(const target of ['sky','bounce','first-light','last-light']){
  const filename=target+'.volume'
  assert.equal(sha('screens/estateGISet8/'+filename),sha('public/light/'+filename))
}
assert.equal(sha('screens/pond22/pond.volume'),sha('public/light/pond.volume'))
const weather={day:'晴昼',rain:'烟雨',night:'夜色',storm:'夜雨',dawn:'晨光',dusk:'薄暮'}
const warnings={}
for(const note of audit.warnings)warnings[note.kind]=(warnings[note.kind]??0)+note.count
const low=Math.min(...audit.warnings.filter(w=>w.kind==='overhead').map(w=>w.value))
const solar=['desktop','mobile'].map(k=>json('solar-trees-'+k))
const base=log('shadowG'),fix=log('shadowH'),day=log('stride22day'),old=log('strideBaseDay')
const coordinates=r=>r.trials.map(({x,z,yaw})=>[x,z,yaw])
assert.deepEqual(coordinates(base),coordinates(fix))
assert.equal(fix.trials.length,32)
assert.deepEqual(fix.faults,[])
assert.deepEqual(day.records.map(r=>[r.id,r.length,r.frames]),old.records.map(r=>[r.id,r.length,r.frames]))
const worst=r=>Math.max(...r.trials.map(t=>t.next.mae))
const flash={before:worst(base),after:worst(fix),count:fix.trials.length}
assert(flash.before>20&&flash.after<1)
flash.weather={}
for(const key of Object.keys(weather)){
  const test=key==='day'?fix:log('shadowH'+key)
  assert.equal(test.light,key)
  assert.deepEqual(test.faults,[])
  assert.deepEqual(coordinates(base),coordinates(test))
  const maxPixel=Math.max(...test.trials.map(t=>t.next.max))
  assert(worst(test)<1&&Math.max(...test.trials.map(t=>t.next.large))<.02)
  flash.weather[key]={count:test.trials.length,worst:worst(test),maxPixel}
}
const totalSolar=Object.values(flash.weather).reduce((s,r)=>s+r.count,0)
const maxPixel=Math.max(...Object.values(flash.weather).map(v=>v.maxPixel))
for(const report of solar){
  assert.equal(report.eyes.length,27)
  for(const r of report.eyes){
    assert.equal(r.roots,report.trees)
    assert.equal(r.missing+r.changed+r.duplicates+r.badPairs+r.directDiff.extra+r.directDiff.changed,0)
    if(r.waterDiff)assert.equal(r.waterDiff.extra+r.waterDiff.changed,0)
    assert.equal(r.main,r.stable)
  }
}
const treks={}
for(const [id,title] of Object.entries(weather)){
  const folder='stride22'+id
  const walk=log(folder)
  assert.equal(walk.light,id)
  assert.deepEqual(walk.faults,[])
  assert.equal(new Set(walk.records.map(r=>r.id)).size,sites.length)
  assert(walk.eyeError<1e-6&&walk.drift<1e-5&&walk.step<.21)
  const {width,height,rate,distance,frames,step,eyeError,drift,seconds}=walk
  const rows=walk.records.flatMap(({id,frames},i)=>{
    const leg=json(folder+'/walk-'+i)
    assert.equal(leg.frames,frames)
    assert.equal(leg.id,id)
    assert.equal(leg.stats.length,frames)
    return leg.stats
  })
  assert.equal(rows.length,frames)
  assert(rows.every(r=>r.every(Number.isFinite)&&r[4]>=1.8))
  const direction=walk.records[1].id==='lanxue'?'正向':'反向'
  const jumps=[]
  for(let i=1;i<rows.length-1;i++){
    const a=rows[i-1],b=rows[i],c=rows[i+1]
    const pulse=Math.max(0,(Math.abs(b[3]-a[3])+Math.abs(c[3]-b[3])-Math.abs(a[3]-c[3]))*.5)
    jumps.push({pulse,frame:i,position:b.slice(0,2)})
  }
  jumps.sort((a,b)=>b.pulse-a.pulse)
  treks[id]={title,width,height,rate,direction,distance,frames,step,eyeError,drift,seconds,largestReversal:jumps[0]}
}
const table=Object.values(treks)
assert.equal(table.length,6)
assert.equal(table.filter(w=>w.direction==='反向').length,3)
const metres=table.reduce((s,w)=>s+w.distance,0),frames=table.reduce((s,w)=>s+w.frames,0)
const panoramas=Object.values(glass).reduce((s,r)=>s+r.length,0)
assert.equal(panoramas,72)
const fps=perf.report.map(f=>f.stats.fps)
const hd={}
for(const light of ['day','rain','storm']){
  const sample=log('perf22hd'+light)
  assert.deepEqual(sample.faults,[])
  assert.deepEqual(sample.blocked,[])
  assert.equal(sample.report.length,7)
  assert.equal(sample.light,light)
  assert.equal(sample.width,1920)
  assert.equal(sample.height,1080)
  assert.equal(sample.dpr,1)
  hd[light]=sample.report.map(({name,id,stats})=>({name,id,fps:stats.fps,p95:stats.p95,slowest:stats.worst}))
}
for(const mode of ['rain','storm'])assert.deepEqual(hd.day.map(x=>x.id),hd[mode].map(x=>x.id))
assert(local.runs.every(u=>u.warnings.length===0))
const checksumVideo=async name=>{
  const h=createHash('sha256')
  for await(const part of createReadStream(name))h.update(part)
  return h.digest('hex')
}
const video={}
for(const [name,film] of [[file+'.mp4','garden.mp4'],[file+'-720p.mp4','garden-compact.mp4']]){
  const hash=await checksumVideo(name)
  assert.equal(hash,await checksumVideo(root+film))
  video[name]=hash
}
const checksums=[file+'.html',book].map(name=>sha(name)+'  '+name).join('\n')
writeFileSync(file+'-校验.txt',checksums+'\n')
writeFileSync('screens/acceptance22.json',JSON.stringify({runs,fields,treks,metres,frames,warnings,
  panoramas,fps,hd,video,flash,checksums,seconds:film.frames/movie.fps},null,2))
const report=`# 光庭版实测记录

[进入三园](http://127.0.0.1:4173/) · [单文件](${file}.html) · [同景对照](${book}) · [1440p 实录](${file}.mp4) · [720p 实录](${file}-720p.mp4) · [可选景名字幕](拙政园漫游-景名导览.srt)

从东北街面向正门，按 W 进入前庭。进兰雪堂后穿过漆屏和月门，绕过缀云峰，向北到芙蓉榭。东池一带可折向秫香馆和天泉亭。回中园可去听雨轩，沿远香堂、小飞虹、香洲、荷风四面亭到见山楼，再向西游览卅六鸳鸯馆、留听阁、与谁同坐轩和浮翠阁。按 M 选择“出入”可找正门、东出口和南出口，选择“步行”可从当前位置沿图中的红线前进。

## 复原范围

- 庭院关系、地形和视线参考[苏州市园林局的园林资料](https://ylj.suzhou.gov.cn/szsylj/sjyc/201905/c1df393edc8745abb20e8a9bd5525782.shtml)和[北寺塔借景资料](https://lhsr.sh.gov.cn/jnylwh/20200824/7cc5e5102094470b94a8f771808c1f53.html)。园地包围框按东西 310 米、南北 168 米建模，另有两段园外街道。矩形包含水面和不可通行区域，不等于实测占地或步行面积。
- [苏州市地方志资料](https://dfzb.suzhou.gov.cn/dfzb/fzxh/201704/298ecfc1035f44b4b24ed541427af4d5.shtml)用于调整听雨轩北池、睡莲、芭蕉、南天井与东侧通路。开启“烟雨”和声音，靠近蕉丛，再转身听两侧雨滴。
- 门楼、兰雪堂、圆光罩及隔扇参考[街区修复记录](https://m.thepaper.cn/newsDetail_forward_32017283)、[兰雪堂介绍](https://www.suzhouhui.com/point/57194.html)、[苏州市园林局建筑资料](https://ylj.suzhou.gov.cn/szsylj/ylys/201903/484421d38f504f5787a8f307925e3ad7.shtml)及[《苏州古典园林营造录》](https://www.xiangshanbang.org.cn/uploads/file/20240304/gudianyuanlinyingzaolu.pdf#page=68)。雕纹、家具位置、部分开间和出口街景为设计推定，供虚拟漫游使用。
- 未使用现场激光测绘、实地摄影测量或实拍高斯场。地形、树木和反射为程序化重建。保留[盆景园赏石试样](http://127.0.0.1:4173/?view=stone-lab&splat=1)，以本地模型生成 32,768 个高斯，按需开启。普通漫游和视频使用可碰撞网格。上层楼面、部分私院及商铺室内没有开放。
- 14 座扩建建筑的建模工程位于 [models/estate.blend](models/estate.blend)。运行时另加门窗玻璃、雕饰面、灯光、栏杆和植物。远景延后切换窗墙，保留玲珑馆的碎冰窗。晨昏投影按日照或相机范围变化刷新，远处极细的檐影在换档后可能短暂保留旧轮廓。

## 实机与几何

| 检查 | 结果 |
| --- | --- |
| 正式预览 | ${data.assets} 份资源逐字节一致，${data.sources.length} 套 Blender 和 GLB 文件配对，浏览器未报错 |
| 断网桌面和触屏模拟 | 每种输入实测 ${sites.length} 个导览点、6 种天候、3 条指路路线，外部资源请求、警告与错误均为零 |
| 双向通行 | ${count(survey.routes.routes)} 组导航全部通过，${survey.routes.portals} 个门洞，指路跟随 ${survey.routes.pointerMetres.toFixed(1)} 米 |
| 地表和树干 | 按 18 厘米间距加密检查，${count(audit.counts.samples)} 个样点、${count(audit.counts.rayTests)} 次射线测试，硬性误差项 ${audit.counts.discrepancies}，视高 1.65 米 |
| 低枝保护 | ${count(audit.counts.woodyFaces)} 个低处投影压成 ${count(audit.counts.woodyPatches)} 组轮廓，${count(audit.parity.checks)} 次对照无漏碰或误碰 |
| 草根贴地 | ${count(verge.patches)} 簇近景地被，${count(verge.slope)} 簇在坡上，${count(verge.pixels)} 个根部顶点与地面插值对照，修正后离地超过 0.1 毫米的顶点为 ${verge.floating} |
| 借景 | 梧竹幽居观景点有 ${borrowed.west.count} 个塔身测试像素，4 倍近观为 ${borrowed.zoom.count}，侧移后为 ${borrowed.shift.count} |
| 池岸 | 光学水线 ${count(pond.total)} 个样本，接缝未闭合 ${pond.unclosed}，99 分位几何残差 ${pond.p99MM.toFixed(3)} 毫米 |

保留 ${warnings.herbs} 次贴近低矮草叶的提示和 ${warnings.overhead} 次较低的上方构件或树枝提示。最低净高 ${low.toFixed(3)} 米。按位置合并后逐张复核 [${audit.warnings.length} 处截图](screens/door22G/)，均未出现穿入人眼的画面。抽样结果不构成任意位置无碰撞问题的保证。

## 阴影刷新

复查一段沿树荫行走时发现的闪白。原先更新日照阴影时，共用树木列表的一帧错误地沿用了投影所需的整园树木位置。现在先按相机位置更新投影，再独立上传当前视野的树木位置。下表每行在固定时刻、固定视角下渲染。

| 位置 | 正常视野 | 修复前刷新帧 | 修复后刷新帧 |
| --- | --- | --- | --- |
| 走向秫香馆 | ![对照](screens/shadowG/solar0-0.jpg) | ![修复前](screens/shadowG/solar0-1.jpg) | ![修复后](screens/shadowH/solar0-1.jpg) |
| 走向天泉亭 | ![对照](screens/shadowG/solar1-0.jpg) | ![修复前](screens/shadowG/solar1-1.jpg) | ![修复后](screens/shadowH/solar1-1.jpg) |

锁定风、水面、曝光和镜头。用 1280 × 720 视口取样，缩至 512 × 288 比较刷新帧和随后的正常帧。晴昼共 ${flash.count} 处，最差一处的 RGB 通道平均绝对差由 ${flash.before.toFixed(3)} 降为 ${flash.after.toFixed(3)}，量程 0 到 255。六种天候共 ${totalSolar} 个机位与天气组合，修正后的刷新帧和下一帧之间，任意单一颜色通道最大的像素差为 ${maxPixel} 级。另用桌面、触屏两套投影参数，逐一核对 ${solar[0].trees} 株树在 9 个角度与 3 个倍率下的可见列表。刷新前后没有缺树或重复投影，触发水面反射的角度也核对了倒影。

## 逐帧步行

每轮从东北街出发，操纵与触屏相同的两个行走轴，沿正式路径规划器给出的路线抵达所有点并回到正门。中间没有传送。渲染时检查落脚、视高、空帧与 WebGL 状态。累计 ${metres.toFixed(1)} 米，${count(frames)} 帧。

| 天候 | 顺序 | 分辨率 | 模拟步进频率 | 距离 | 检查帧数 |
| --- | --- | --- | --- | --- | --- |
${table.map(w=>'| '+w.title+' | '+w.direction+' | '+w.width+' × '+w.height+' | '+w.rate+' Hz | '+w.distance.toFixed(1)+' 米 | '+count(w.frames)+' |').join('\n')}

模拟步进频率用来复现同一路径。实际帧率另测，使用本机 RTX 3070 Laptop、Chrome、${perf.width} × ${perf.height}、像素倍率 ${perf.dpr}，在 ${fps.length} 处转动视角。各机位平均帧率为 ${Math.min(...fps).toFixed(1)} 至 ${Math.max(...fps).toFixed(1)} FPS，设备、窗口尺寸及天气会影响结果。详见[逐机位实测](screens/perf22final/report.json)。

最亮和最暗的相邻帧有时来自近处的梁柱。复拍时用原行走路线、步幅和朝向重现连续六帧。与谁同坐轩的木柱在[晴昼](screens/corner22day/16-3.jpg)和[烟雨](screens/corner22rain/16-3.jpg)的同一位置经过屏幕左侧。走到别有洞天，[浅墙](screens/corner22day/21-1.jpg)移出视野，[门洞内侧](screens/corner22day/21-4.jpg)短暂遮住了天空。

### 1920 × 1080 实测

同一组 7 个机位，像素倍率固定在 1，转动镜头各 5 秒。每格为该机位的平均 FPS。实际漫游会随窗口和设备自动调整渲染倍率。烟雨和夜雨还会渲染湿地反射，低谷时可缩小浏览器窗口。每次测试都在前一次退出后单独运行。

| 地点 | 晴昼 | 烟雨 | 夜雨 |
| --- | --- | --- | --- |
${hd.day.map((r,i)=>'| '+r.name+' | '+['day','rain','storm'].map(k=>hd[k][i].fps.toFixed(1)).join(' | ')+' |').join('\n')}

以夜雨为例，平均帧率最低的机位是${hd.storm.toSorted((a,b)=>a.fps-b.fps)[0].name}。单帧最长间隔出现在${hd.storm.toSorted((a,b)=>b.slowest-a.slowest)[0].name}，为 ${Math.max(...hd.storm.map(t=>t.slowest)).toFixed(1)} 毫秒，转身时可能感觉卡顿。触屏通过浏览器模拟，未在实体手机上测量帧率。

[晴昼数据](screens/perf22hdday/report.json) · [烟雨数据](screens/perf22hdrain/report.json) · [夜雨数据](screens/perf22hdstorm/report.json)

## 六处直接入园

分别冷启动本地服务版和断网版，直接打开链接。核对首屏天气名、导览点数和 WebGL 状态，截图时隐藏界面。风、水波和云层使用独立运行的时钟，两版的细节会有差异。下表来自 [1920 × 1080 实测](screens/entry22/report.json)。

| 天候 | 直接进入 | 预览画面 | 离线画面 |
| --- | --- | --- | --- |
${entry.results.map(({label,light,view})=>'| '+label+' | ['+({rain22:'听雨轩',dawnbridge:'曲桥',furongRound:'芙蓉榭',redbridge:'小飞虹',hallwater:'远香堂',isle22:'见山楼'})[view]+'](http://127.0.0.1:4173/?view=scene-'+view+'&light='+light+') | [查看](screens/entry22/'+light+'-web.jpg) | [查看](screens/entry22/'+light+'-offline.jpg) |').join('\n')}

## 光照与输出

9 个重叠分区各计算 8 组。每区每组用 3,072 个天光方向，间接光用 896 条初次射线、448 条散射射线和 5 次反弹。首四组与最终合并结果的归一化均方根差为天光 ${fields.sky}、晴昼 ${fields.day}、晨光 ${fields.dawn}、薄暮 ${fields.dusk}。这个差值衡量采样稳定性，不能衡量和实景的差距。窗景按 12 处建筑、6 种天气重拍共 ${panoramas} 张环境贴图，近距离仍可能有视差误差。

单文件 ${mb(file+'.html')} MB，对照页 ${mb(book)} MB。两者放在同一目录即可从对照页跳入对应场景。16 组画面锁定相机、视高、视角、倍率和风相位。同一位置的两图均来自浏览器渲染。

影片有 ${shots.length} 段、${count(movie.frames)} 帧，${movie.w} × ${movie.h}、${movie.fps} FPS，时长 ${movie.frames/movie.fps} 秒。逐帧以 3840 × 2160 渲染后缩采样，采用本机 Blender 序列编辑器封装 H.264 与 AAC 立体声。已重新解码 ${movie.samples.length} 个首中尾样本，最大平均绝对通道差为 ${Math.max(...movie.samples.map(s=>s.mae)).toFixed(2)} 级，量程 0 到 255。轻量版 ${mb(file+'-720p.mp4')} MB，分辨率 ${compact.w} × ${compact.h}，同样核对了 ${compact.samples.length} 个解码画面。两种分辨率共用一份外置字幕，可在播放器中另行加载。影片为分段剪辑，含原生环境音，无配乐。影片及静帧对照在最后一次实时树影刷新修正前录制。互动版包含后续修正。随后用修正后的互动版按原路线每段复拍 7 帧，共 [${reshoot.frames} 帧](screens/finalShotsH/report.json)，另复测 [${recheck.report.length} 个固定视角](screens/final48H/report.json)，都能站立并维持 1.65 米视高。

[离线双页包](拙政园漫游-光庭版-离线双页.zip)约 ${mb('拙政园漫游-光庭版-离线双页.zip')} MB。压缩包内两份网页、说明、校验文件都已按 SHA-256 对照原件。两份录像单独存放，已分别对照 Blender 导出文件的 SHA-256 值。

## 复测

推荐使用 Node.js 24。安装依赖后先运行 \`npm run build\`、\`npm run standalone:light\`、\`npm run preview -- --port 4173 --strictPort\`。在第二个终端按顺序运行下列检查。

\`\`\`powershell
npm run check:light
npm run check:light-offline
node tests/estate-release.mjs
node tests/preview.mjs
node tests/scene-entry.mjs
node tests/observe.mjs final48H --set=studies --width=1600 --dpr=1.2
node tools/promenade.mjs finalShotsH --probes=7 --width=1920
node tests/distribution.mjs
node tests/tour-book.mjs --enter
node tests/estate-eye-cpu.mjs --pitch=.18 --parity --out=eye22G
node tests/solar-casters.mjs --strict --save
node tests/solar-casters.mjs --strict --save --phone
node tests/solar-step.mjs shadowH
foreach ($time in 'dawn','dusk','night','rain','storm') {
  node tests/solar-step.mjs "shadowH$time" "--light=$time"
}
node tools/estate-summary.mjs
\`\`\`

六轮实走用 \`node tests/foot-tour.mjs stride22day --light=day --width=1280 --hz=24\`。依次将目录名后缀和天候改为 \`rain\`、\`dawn\`、\`night\`、\`storm\`、\`dusk\`。其中 rain、night、dusk 附加 \`--reverse\`。实走会占用显卡，请依次运行。

启动发行版时使用的本地地址为 127.0.0.1。复测性能请在同一台机器上关闭其他重负载程序，保持单个窗口前台运行，按顺序执行。

\`\`\`powershell
node tests/observe.mjs perf22final --seconds=5 --width=1280 --dpr=1 --no-images --only=gate,lanxue,rain22,rainSide,meadow22,dawnbridge,westGate22,borrow22,stonework,fanBench
foreach ($time in 'day','rain','storm') {
  node tests/observe.mjs "perf22hd$time" "--light=$time" --seconds=5 --width=1920 --dpr=1 --no-images --only=gate,rain22,meadow22,dawnbridge,westGate22,redbridge,fanBench
}
\`\`\`

如需重拍，保留三园版快照后执行 \`npm run book:capture\`。光照复算参数与输出校验值保存在 [ensemble.json](screens/estateGISet8/ensemble.json)。整套测试摘要见 [acceptance22.json](screens/acceptance22.json)，影片镜头定义见 [film-shots.mjs](tools/film-shots.mjs)。
`
writeFileSync('光庭版验收.md',report)
console.log('Light review',table.length,'traversals',frames,'frames',metres.toFixed(1),'metres')
