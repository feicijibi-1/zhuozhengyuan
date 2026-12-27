import {views,foliageViews} from '../src/lookouts.js'
import {copyFileSync,existsSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs'

const sets=['screens','screens/before']
const images=['garden',...Array.from({length:6},(_,i)=>'view'+i)]
if(sets.every(folder=>images.every(name=>existsSync(folder+'/'+name+'.jpg')))){
  for(const folder of sets){
    mkdirSync('dist/'+folder,{recursive:true})
    for(const image of images){
      const file=folder+'/'+image+'.jpg'
      copyFileSync(file,'dist/'+file)
    }
  }
  copyFileSync('精修对比.html','dist/compare.html')
  console.log('Seven matched camera pairs available at /compare.html')
}

const folders=['screens/baseline8/details','screens/details']
const closeups=['lotus-water','bridge','flower','roof','east-hill','tower','borrowed-view','framed','creek','pool']
if(folders.every(folder=>closeups.every(name=>existsSync(folder+'/'+name+'.jpg')))){
  for(const folder of folders){
    mkdirSync('dist/'+folder,{recursive:true})
    for(const name of closeups){
      const file=folder+'/'+name+'.jpg'
      copyFileSync(file,'dist/'+file)
    }
  }
  copyFileSync('本轮对比.html','dist/closeups.html')
  console.log('Ten matched close-ups available at /closeups.html')
}

const scenes=[
  ['passage','月洞门'],['hall','远香堂茶席'],['tower','见山楼'],['boat','香洲'],
  ['window','鸳鸯馆'],['bridge','曲桥望亭'],['framed','双亭对景'],['autumn-window','隔窗观池'],
  ['carving','亭内仰望'],['borrowed-view','西山南望']
]
const lightingPairs=['screens/baseline9/details','screens/details']
if(lightingPairs.every(folder=>scenes.every(([name])=>existsSync(folder+'/'+name+'.jpg')))){
  for(const folder of lightingPairs){
    mkdirSync('dist/'+folder,{recursive:true})
    for(const [name] of scenes){
      const file=folder+'/'+name+'.jpg'
      copyFileSync(file,'dist/'+file)
    }
  }
  const html=readFileSync('本轮对比.html','utf8')
    .replaceAll('本轮对比','光影精修')
    .replaceAll('screens/baseline8/details/','screens/baseline9/details/')
    .replace(/const scenes = \[[\s\S]*?\n  \]/,'const scenes = '+JSON.stringify(scenes))
    .replace("'上一版' : '这一版'","'水岸版' : '光影版'")
    .replace('</style>',[
      '#enter { color:var(--gilt); text-decoration:none; border:1px solid #e5c27f99; border-radius:5px; font:14px/2.2 "Microsoft YaHei",sans-serif; padding:0 .85em; white-space:nowrap }',
      '#enter:hover,#enter:focus-visible { background:var(--gilt); color:var(--ink) }',
      '@media(max-width:620px){#enter {font-size:13px; padding:0 .55em} .toolbar {gap:9px}}',
      '@media(max-width:360px){.toolbar svg{display:none}}','</style>'
    ].join('\n'))
    .replace('<button id="swap"', '<a id="enter" href="./" title="从画面所在位置开始漫游">从此入园</a>\n      <button id="swap"')
    .replace('active = index', "active = index\n    byId('enter').href=(location.protocol==='file:'?'http://127.0.0.1:4173/':'./')+'?view='+scenes[index][0]")
  if(!existsSync('光影对比.html')||readFileSync('光影对比.html','utf8')!==html)writeFileSync('光影对比.html',html)
  writeFileSync('dist/lighting.html',html)
  console.log('Ten lighting comparisons with walking links available at /lighting.html')
}
const leaves=['screens/leaf19before/','screens/leaf19after/']
if(existsSync('光影对比.html')&&leaves.every(folder=>foliageViews.every(([key])=>existsSync(folder+key+'.jpg')))){
  for(const folder of leaves){
    mkdirSync('dist/'+folder,{recursive:true})
    for(const [key] of foliageViews)copyFileSync(folder+key+'.jpg','dist/'+folder+key+'.jpg')
  }
  const album=readFileSync('光影对比.html','utf8')
    .replaceAll('光影精修','枝叶细看')
    .replaceAll('16 / 9','8 / 5')
    .replaceAll('screens/baseline9/details/',leaves[0])
    .replaceAll('screens/details/',leaves[1])
    .replace(/const scenes = .+/, 'const scenes = '+JSON.stringify(foliageViews.map(([id,title])=>[id,title])))
    .replace("'水岸版' : '光影版'","'荷风版' : '叶影版'")
    .replace("+'?view='+scenes[index][0]","+'?view=leaf-'+scenes[index][0]")
  writeFileSync('枝叶对比.html',album.replace('http://127.0.0.1:4173/','拙政园漫游-叶影版.html'))
  writeFileSync('dist/leaves.html',album)
  console.log(foliageViews.length,'paired leaf studies at /leaves.html')
}
const phases=['screens/sun13/dawn-','screens/sun13/dusk-','screens/details/','screens/baseline10/details/']
const plates=phases.flatMap(prefix=>views.map(([name])=>prefix+name+'.jpg'))
if(plates.every(file=>existsSync(file))){
  for(const file of plates){
    mkdirSync('dist/'+file.slice(0,file.lastIndexOf('/')),{recursive:true})
    copyFileSync(file,'dist/'+file)
  }
  copyFileSync('晨昏对比.html','dist/seasons.html')
  console.log('19 views in two lighting and version studies at /seasons.html')
}

// Keep the previous gallery and its fixed camera order intact. Generate a
// companion view with the last release on the left and the live build on the right.
const last='screens/baseline15/details/'
if(plates.every(file=>existsSync(file))&&views.every(([id])=>existsSync(last+id+'.jpg'))){
  mkdirSync('dist/'+last,{recursive:true})
  for(const [id] of views)copyFileSync(last+id+'.jpg','dist/'+last+id+'.jpg')
  const html=readFileSync('晨昏对比.html','utf8')
    .replaceAll('晨昏对照','荷风写实')
    .replaceAll('screens/baseline10/details/',last)
    .replace("'上一版' : '本轮晴昼'","'晨昏版' : '荷风版'")
    .replace('>更新前后<','>写实对照<')
    .replace('  show(0)','  study(false)')
  if(!existsSync('写实对比.html')||readFileSync('写实对比.html','utf8')!==html)writeFileSync('写实对比.html',html)
  writeFileSync('dist/realism.html',html)
  console.log(views.length+' comparisons with the preceding release at /realism.html')
}
