// Optional location captions for either size of the garden walkthrough.
// Keep the movie free of overlays. Match cue starts to the actual edits.
import assert from 'node:assert/strict'
import {readFileSync,writeFileSync} from 'node:fs'
import {shots} from './film-shots.mjs'
const captions={
  gate:'东北街 ｜ 拙政园正门',
  first:'东园 ｜ 前庭',
  lan:'东园 ｜ 兰雪堂',
  screen:'兰雪堂 ｜ 案上石屏',
  furong:'东园 ｜ 芙蓉榭',
  iris:'芙蓉榭 ｜ 圆光罩',
  across:'东园 ｜ 池岸柳色',
  garden:'东园 ｜ 草坡',
  round:'中园 ｜ 梧竹幽居，借景北寺塔',
  hall:'中园 ｜ 远香堂',
  rainbow:'中园 ｜ 小飞虹',
  boat:'中园 ｜ 香洲',
  steps:'中园 ｜ 曲桥望荷风四面亭',
  lotus:'中园 ｜ 桥边夏荷',
  tower:'中园 ｜ 隔水望见山楼',
  passage:'中西园之间 ｜ 别有洞天',
  loft:'西园 ｜ 浮翠阁',
  fan:'西园 ｜ 与谁同坐轩',
  stoneDesk:'与谁同坐轩 ｜ 扇窗',
  bird:'西园 ｜ 留听阁',
  west:'西园 ｜ 卅六鸳鸯馆',
  boatRain:'中园 ｜ 听雨轩东廊',
  rain:'听雨轩 ｜ 隔扇望北池',
  leaves:'听雨轩 ｜ 雨打芭蕉',
  storm:'中园 ｜ 小飞虹夜雨',
  night:'中园 ｜ 荷风四面亭'
}
const folder='screens/reel22/'
const timeline=JSON.parse(readFileSync(folder+'timeline.json'))
assert.deepEqual(timeline.items.map(s=>s.shot),shots)
assert.deepEqual(Object.keys(captions),shots.map(s=>s[0]))
const pad=(n,k=2)=>String(n).padStart(k,'0')
const clock=ms=>[Math.floor(ms/3600000),Math.floor(ms/60000)%60,Math.floor(ms/1000)%60]
  .map(n=>pad(n)).join(':')+','+pad(ms%1000,3)
let stop=0
const cues=timeline.items.map(({shot,offset,count},n)=>{
  assert.equal(offset,stop)
  stop+=count
  const start=Math.round(1000*offset/timeline.fps)
  const end=Math.min(Math.round(1000*stop/timeline.fps)-400,start+3250)
  assert(end>start+2000)
  return [n+1,clock(start)+' --> '+clock(end),captions[shot[0]]].join('\r\n')
})
assert.equal(stop,timeline.frames)
const file='拙政园漫游-景名导览.srt'
writeFileSync(file,'\ufeff'+cues.join('\r\n\r\n')+'\r\n')
const check=readFileSync(file,'utf8').trim().split('\r\n\r\n')
assert.deepEqual(check,cues)
console.log(check.length,'optional place captions covering',stop,'frames at',timeline.fps,'fps')
