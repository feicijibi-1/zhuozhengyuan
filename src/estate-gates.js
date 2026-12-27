import * as T from 'three'
import { admissions,courtGardens } from './estate-arrival.js'
import { entranceCarving } from './estate-carving.js'
import { rng } from './textures.js'
import { workshop,pair } from './estate-gate-workshop.js'
import { streetBed } from './estate-forecourt.js'

const {PI:pi,sin,cos,abs,max,min,sqrt}=Math
const coal=0x3d4140,smoke=0x72746f,limestone=0xb4b3a7,ivory=0xece6d9
const walnut=0x49291e,ebony=0x2d231f,brass=0xaa783d

// A restrained rise at the ends of the ridge, a shallow concave field and
// a second tier of projecting rafters. The gate drip tiles have real throats.
function cap(f,u,v,y,w,d,rise,detail=false){
  const {box,face,wood,bar,tiles,stone}=f
  const a=w/2,b=d/2,rows=detail?5:2,cols=detail?14:4
  const wall=detail==='wall',lift=wall?.119:detail?.21:.104
  function h(x,t){
    return y+rise*(1-t)**1.43+lift*(abs(x)/a)**6*(.8+.45*t)
  }
  function surface(x,t){
    const k=Math.min(cols-1,Math.floor((x+a)*cols/w))
    const start=w*k/cols-a
    return T.MathUtils.lerp(h(start,t),h(start+w/cols,t),(x-start)*cols/w)
  }
  for(const s of pair){
    const p=(x,t)=>[u+x,h(x,t),v+s*t*b]
    const pitch=w/Math.round(w/.19)
    for(let i=0;i<cols;i++){
      const l=(i/cols-.5)*w,r=l+w/cols
      for(let j=0;j<rows;j++){
        const t=j/rows,k=(j+1)/rows
        const uv=(x,t)=>[(x+a)/pitch/8+.0625,(1-t)*b/1.69]
        face(tiles,[p(l,k),p(r,k),p(r,t),p(l,t)],0xffffff,
          [...uv(l,k),...uv(r,k),...uv(r,t),...uv(l,t)])
      }
      const beam=(x,t,dy)=>[u+x,h(x,t)+dy,v+b*t*s]
      bar(beam(l,1,-.075),beam(r,1,-.075),.131,.151,ebony)
      if(s>0){
        // The shop rafters project beyond the lower ceiling. This second
        // fascia joins their tips to the tiled lip, including at the gable.
        if(!detail)bar(beam(l,.981,-.193),beam(r,.981,-.193),.142,.129,0x473227)
        bar(beam(l,0,.037),beam(r,0,.037),.162,.264,0x383a39)
        bar(beam(l,0,.137),beam(r,0,.137),.064,.281,0x54554e)
        if(detail)bar(beam(l,0,.171),beam(r,0,.171),.019,.245,0x72746e)
      }
      face(stone,[beam(l,1,-.095),beam(r,1,-.095),beam(r,1,0),beam(l,1,0)],coal)
      face(stone,[beam(l,1,-.088),beam(r,1,-.088),beam(r,0,-.087),beam(l,0,-.087)],0x473b34)
    }
    const end=s*a
    for(let i=0;i<rows;i++){
      const m=i/rows,n=(i+1)/rows
      for(const sign of pair){
        const q=(t,off=0)=>[u+end,h(end,t)+off,v+sign*b*t]
        bar(q(m,.027),q(n,.027),.161,.179,coal)
        face(stone,[[u+end,y-.094,v+m*b*sign],[u+end,y-.094,v+n*b*sign],q(n),q(m)],0x686965)
      }
    }
    if(!detail)continue
    const count=Math.round(w/.19),arcs=wall?3:5
    for(let j=0;j<=count;j++){
      const x=(j-count*.5)*pitch,top=surface(x,1),r=pitch*.218
      const out=wall?.092:.119
      const edge=(i,t=1)=>[u+x+cos(i*pi/arcs)*t*r,top+sin(i*pi/arcs)*t*r-.007,v+s*(b+out)]
      const lip=i=>[u+x+cos(i*pi/arcs)*r,surface(x,.89)+sin(i*pi/arcs)*r,v+s*b*.89]
      for(let i=0;i<arcs;i++){
        face(stone,[edge(i),edge(i+1),lip(i+1),lip(i)],j%5?0x555b5c:0x4e5252)
        face(stone,[edge(i),edge(i+1),edge(i+1,.73),edge(i,.73)],0x838582)
        face(stone,[edge(i,.73),edge(i+1,.73),[u+x,top-.007,v+s*(b+out-.051)]],0x202323)
      }
      if(j===count)continue
      const mid=x+pitch*.5,level=surface(mid,1),fore=v+s*(b+out-.02)
      const shade=.846+.103*sin(j*3.361+u)
      // The draining pan sits under the neighbouring covers. Both flanks
      // roll down to a rounded, slightly proud drip instead of a flat fan.
      for(const q of pair){
        const dx=mid+q*pitch*.319
        const corner=[u+dx,surface(dx,1)-.007,fore]
        const throat=[u+mid,level-.028,fore+s*.011]
        face(stone,[corner,throat,[u+mid,level-.022,v+s*b],[u+dx,surface(dx,1),v+s*b]],0x575b5a,null,shade)
        face(stone,[corner,throat,[u+mid,level-.078,fore+s*.022],[u+mid+q*.042,level-.059,fore+s*.014]],0x787975,null,shade)
      }
      if(j%2===0)bar([u+mid,surface(mid,.45)-.167,v+s*b*.45],[u+mid,level-.168,v+s*(b-.043)],.078,.095,wall?0x403b34:0x55372c)
    }
  }
  box(u,y-.191,v,w-.3,.11,max(.32,d-.82),coal)
  wood(u,y-.271,v,w-.404,.059,max(.29,d-.926),ebony)
}

// A narrow lime seam surrounds each rubbed brick. Keep it on the same
// centreline from one side of the opening to the other.
function chequer(f,x0,x1,y0,y1,z){
  f.face(f.bricks,[[x0,y0,z],[x1,y0,z],[x1,y1,z],[x0,y1,z]],0x9b9d98)
}

function wicket(f,side){
  const {box,wood,round,ring,stop}=f
  const a=side*7.41
  // The outer wall's drip reaches 454 mm into the court. The wicket
  // backing conceals that edge and still sits inside its 480 mm plinth.
  box(a,2.073,.067,4.52,4.146,1.072,0x838884)
  chequer(f,a-2.26,a+2.26,.448,4.079,.614)
  box(a,.232,.092,4.552,.464,1.144,smoke)
  box(a,.466,.092,4.555,.059,1.207,0x95978e)
  stop(a,.092,4.56,1.207)
  cap(f,side*7.551,.092,4.339,4.817,2.119,.632,true)
  for(const t of pair){
    const face=.092+t*.661
    const z=offset=>face+t*offset
    box(a,1.298,z(-.108),2.358,2.596,.084,0x323534)
    box(a,2.613,z(-.018),2.649,.173,.181,0xaaa99c)
    box(a,2.712,z(.008),2.748,.053,.234,0x777b75)
    box(a,.068,z(.007),2.442,.136,.271,0x91928b)
    for(const s of pair){
      const c=a+.553*s
      box(a+t*s*1.209,1.352,z(-.016),.191,2.704,.172,limestone)
      box(a+t*s*1.127,1.28,z(.046),.051,2.552,.083,0x909489)
      box(a+t*s*1.218,.212,z(.027),.233,.424,.243,smoke)
      wood(c,1.318,z(-.041),1.095,2.438,.074,0x271f1b)
      for(const sign of pair)wood(c+sign*.503,1.308,z(.029),.079,2.449,.106,0x49312a)
      for(const y of [.174,.823,1.459,2.457])wood(c,y,z(.014),.958,.093,.092,0x482f24)
      for(let i=0;i<6;i++)wood(c+(i-2.5)*.149,.481,z(.008),.142,.521,.048,i%2?0x412c26:0x3c2a23)
      for(let i=-3;i<=3;i++)wood(c+i*.124,1.651,z(.017),.026,1.562,.047,0x604338)
      for(let i=0;i<7;i++)wood(c,1.03+.198*i,z(.044),.953,.022,.024,0x583b32)
      for(const y of [1.734,2.116])for(let j=-1;j<=1;j++){
        const mid=c+j*.248
        for(const sign of pair){
          f.bar([mid-.101,y,z(.064)],[mid,y+sign*.101,z(.064)],.019,.021,0x644d38)
          f.bar([mid+.101,y,z(.064)],[mid,y+sign*.101,z(.064)],.019,.021,0x644d38)
        }
      }
      round(a+s*.151,1.458,z(.062),.071,.052,0x836334,pi/2)
      round(a+s*.151,1.458,z(.093),.031,.058,0xa38654,pi/2)
      ring(a+s*.151,1.393,z(.118),.071,0x927549)
    }
  }
  stop(a,.092,2.707,1.648)
}

// The mouldings are carried over the corners and step out under the clay
// coping. Small stepped brick supports cast distinct shadows at noon.
function cornice(f,clear,w,h,depth,front){
  const {box,wood,round}=f
  for(const t of pair){
    const v=depth/2
    for(const [level,breadth,amount,shade] of [
      [.505,.049,.085,0x777c77],[.463,.035,.142,0x9da29b],[.413,.065,.153,0x535959],
      [.354,.062,.205,0x8f928c],[.293,.058,.257,0x767972]]){
      box(0,h-level,t*(v+amount/2-.014),w+.09+amount*.64,breadth,amount+.03,shade)
    }
    const n=front?24:17
    for(let i=0;i<n;i++){
      const x=w*((i+.5)/n-.5)
      box(x,h-.387,t*(v+.158),.087,.105,.123,i%2?0x878a82:0x7f847d)
    }
    wood(0,clear-.167,t*.604,front?6.02:5.02,.296,.182,walnut)
    wood(0,clear-.302,t*.629,front?5.94:4.94,.071,.197,0x39241d)
    for(let j=-2;j<=2;j++){
      const u=j*.636
      round(u,clear-.207,t*.751,.084,.163,0x654636,pi/2)
      round(u,clear-.207,t*.835,.069,.029,0x36231b,pi/2)
      round(u,clear-.207,t*.854,.048,.013,0x785634,pi/2)
    }
  }
}

// An octagonal keeper and swinging pull. Its furthest point is inside the
// thickness already reserved for the folded leaf and its binding straps.
function pull(f,s,clear,reach,front){
  const y=front?1.433:1.218,z=.848-reach
  const p=(i,r,d)=>[s*(clear-d),y+cos((i+.5)*pi/4)*r,z+sin((i+.5)*pi/4)*r]
  for(let i=0;i<8;i++){
    const k=i+1
    f.face(f.stone,[p(i,.097,.161),p(k,.097,.161),p(k,.098,.192),p(i,.098,.192)],0x674926)
    f.face(f.stone,[p(i,.098,.192),p(k,.098,.192),p(k,.081,.198),p(i,.081,.198)],0x9c7739)
    f.face(f.stone,[p(i,.081,.198),p(k,.081,.198),p(0,0,.202)],0x866231)
  }
  f.sphere(s*(clear-.207),y,z,.037,.037,.037,0xaa8247)
  f.ring(s*(clear-.227),y-.089,z,.089,0x9d773a,pi/2)
}

// The open leaves occupy the reveals, not the path. The transverse board
// at the head and both folded leaves line up with the actual collision gap.
function portal(batch,name,x,z,yaw,front=false){
  const f=batch(name,x,z,yaw)
  const {wood,box,stop,plaster,stone,round,lamp,print}=f
  const east=yaw!==0
  const clear=front?3:2.5,w=front?10.3:east?8.37:8.61,h=front?5.918:east?4.13:4.47
  const gate=front?3.686:east?2.889:3.103,side=w/2-clear
  const brick=front?0x626560:ivory,skin=front?stone:plaster
  const depth=front?1.57:east?1.309:1.423
  box(0,(gate+h)/2,0,w,h-gate,depth,brick,skin)
  if(front)chequer(f,-w/2,w/2,gate,h-.469,depth*.5+.011)
  for(const s of pair){
    const u=s*(clear+side/2)
    if(front)chequer(f,u-side*.5,u+side*.5,.451,gate,depth*.5+.011)
    box(u,gate/2,0,side,gate,depth,brick,skin)
    stop(u,0,side+.125,depth+.22)
    box(u,.215,0,side+.065,.43,depth+.16,smoke)
    box(u,.435,0,side+.125,.077,depth+.22,limestone)
    const post=s*(clear+.058),tone=front?0x49231d:0x533328
    for(const a of pair){
      box(post,gate*.5,a*(depth/2+.09),.253,gate,.194,limestone)
      box(s*(clear-.059),gate*.5,a*(depth/2+.11),.084,gate,.221,0x85877c)
      if(s>0)box(0,gate-.072,a*(depth/2+.099),clear*2+.528,.229,.193,smoke)
      if(s>0)box(0,gate+.068,a*(depth/2+.111),clear*2+.623,.059,.229,limestone)
    }
    const leaf=s*(clear-.09),reach=front?2.88:2.39
    wood(leaf,gate*.47,-reach*.5+.51,.141,gate*.94,reach,tone)
    stop(leaf-s*.042,-reach*.5+.51,.243,reach+.076)
    for(let j=0;j<8;j++){
      const depth=.51-(j+.5)*reach/8
      wood(leaf-s*.073,gate*.47,depth,.024,gate*.91,reach/8-.008,j%2?0x3c2822:0x422621)
    }
    pull(f,s,clear,reach,front)
    for(const l of [.11,.48,.864]){
      wood(leaf-s*.102,l*gate,-reach*.5+.51,.068,.101,reach-.04,ebony)
      for(let j=0;j<5;j++)f.sphere(leaf-s*.134,l*gate,.4-j*(reach-.23)*.25,.023,.031,.031,brass)
    }
    for(const v of [.483,.56-reach])wood(leaf-s*.107,gate*.47,v,.078,gate*.94,.079,ebony)
    wood(s*(clear-.088),gate*.477,.561,.204,gate*.954,.257,tone)
    stop(s*(clear-.086),.569,.22,.283)
    // The folded door pivots on its own pintle. At a glancing angle the
    // bands and the moulded stops separate it from the pale stone reveal.
    round(s*(clear-.185),gate*.452,.493,.048,gate*.892,ebony)
    for(const y of [.19,gate*.471,gate*.863]){
      round(s*(clear-.185),y,.493,.057,.083,brass)
    }
    for(const face of pair){
      for(let i=0;i<3;i++){
        const x=s*(clear-.231-i*.105),d=face*.556
        wood(x,gate-.331+i*.048,d,.128,.204-i*.044,.176,walnut)
      }
      const z=face*(depth/2+.153)
      box(s*(clear+.118),gate-.219,z,.453,.112,.153,0x85857c)
      box(s*(clear+.118),gate-.301,z,.358,.051,.118,limestone)
      box(s*(clear+.118),.327,z,.428,.619,.093,smoke)
      box(s*(clear+.118),.644,z,.458,.079,.11,limestone)
      stop(s*(clear+.118),z,.458,.11)
    }
    const p=s*(clear+.388),q=depth*.5+.478
    stop(p,q,.568,.81)
    box(p,.122,q,.565,.244,.806,smoke)
    box(p,.265,q,.511,.093,.75,limestone)
    box(p,.439,q-.161,.416,.407,.469,0x93948a)
    // Paired stone door drums, built up in concentric mouldings.
    for(const [radius,thick,color] of [[.348,.437,0x84867e],[.302,.479,limestone],[.252,.497,smoke],[.222,.512,0xa4a49b]]){
      const point=(a,d)=>[p+d,.615+sin(a)*radius,q+cos(a)*radius]
      for(let j=0;j<20;j++){
        const a=j*pi*.1,b=a+pi*.1,d=thick*.5
        f.face(stone,[point(a,-d),point(b,-d),point(b,d),point(a,d)],color)
        for(const t of pair)f.face(stone,[[p+d*t,.615,q],point(a,d*t),point(b,d*t)],color)
        if(radius===.222)for(const t of pair){
          const mould=(u,r,d)=>[p+t*d,.615+sin(u)*r,q+cos(u)*r]
          f.face(stone,[mould(a,.207,.255),mould(b,.207,.255),mould(b,.193,.269),mould(a,.193,.269)],0x898d85)
          f.face(stone,[mould(a,.193,.269),mould(b,.193,.269),mould(b,.181,.27),mould(a,.181,.27)],0xb6b6a8)
          f.face(stone,[mould(a,.181,.27),mould(b,.181,.27),mould(b,.169,.255),mould(a,.169,.255)],0x798079)
        }
      }
    }
    const lampX=s*(front?4.186:clear+.712)
    for(const t of pair){
      const x=t>0?lampX:s*(clear+.506)
      wood(x,h-.305,t*(depth*.497+.174),.091,.093,.886,ebony)
      lamp(x,h-.337,t*(depth/2+.459),front&&t>0?.962:.841,t>0&&front)
    }
    if(front)wicket(f,s)
  }
  cap(f,0,0,h,w+(east?.531:.809),depth+(east?1.29:1.49),front?.766:east?.618:.839,true)
  cornice(f,gate,w,h,depth,front)
  if(front){
    entranceCarving(f)
    const x=4.412
    box(x,1.911,.801,.516,.262,.049,0x777b79)
    print(x,1.911,.832,.479,.233,'178号')
    // The wayfinding plate sits clear of the fully opened gate leaf.
    box(-4.311,.136,1.225,.779,.272,.413,0x7b817c)
    box(-4.311,.82,1.225,.633,1.293,.206,0x4e5552)
    box(-4.311,.27,1.225,.699,.044,.321,0x393f3c)
    box(-4.311,.304,1.225,.664,.034,.251,0x85877a)
    box(-4.311,1.413,1.225,.657,.029,.228,0x333a35)
    box(-4.311,1.465,1.225,.688,.053,.231,0x8c8c82)
    box(-4.311,1.091,1.334,.574,.378,.031,0x888572)
    print(-4.311,1.091,1.352,.546,.35,'入口')
    for(const t of pair)box(-4.311,.402+.943*(1+t)/2,1.329,.465,.011,.009,0x888572)
    stop(-4.311,1.225,.779,.413)
  }else{
    for(const t of pair){
      const v=t*(depth/2+.077)
      box(0,h-.867,v,1.589,.538,.156,0x70736b)
      box(0,h-.867,v+t*.073,1.511,.461,.062,0x3c3933)
      print(0,h-.867,v+t*.109,1.429,.416,name,t<0)
    }
  }
  f.flush()
}

function court(batch){
  const f=batch('门庭 · 入胜通幽',86,94.65)
  const {wood,stone,plaster,box,face,print,stop}=f
  const h=3.419,r=1.446,cy=1.121,end=12.04
  const a0=-Math.asin(cy/r)
  for(const s of pair){
    const c=s*6.318
    const wall=(a,b)=>{
      const m=s*(a+b)*.5
      box(m,h*.5,0,b-a,h,.383,ivory,plaster)
      box(m,.183,0,b-a,.366,.444,smoke)
    }
    wall(2.13,abs(c)-r)
    wall(abs(c)+r,end)
    box(s*2.236,1.732,0,.222,3.464,.431,0xc4c1b4)
    box(s*2.236,.209,0,.265,.418,.484,smoke)
    stop(s*2.236,0,.265,.484)
    box(s*2.236,3.326,0,.316,.126,.572,smoke)
    const entry=sqrt(r*r-cy*cy)
    for(const q of pair){
      const edge=c+q*entry,other=q===s?s*end:s*2.13
      stop(.5*(edge+other),0,abs(edge-other),.546)
      const p=(a,offset,z)=>[c+q*cos(a)*(r+offset),cy+sin(a)*(r+offset),z]
      for(let i=0;i<34;i++){
        const a=a0+(pi*.5-a0)*i/34,b=a0+(pi*.5-a0)*(i+1)/34
        const k=[0x9e9e93,0xa3a497,0x999b92,0x9fa295][Math.floor(i/5)%4]
        face(stone,[p(a,0,-.252),p(a,0,.252),p(b,0,.252),p(b,0,-.252)],smoke)
        for(const z of [-.192,.192]){
          const cap=(a)=>a<0?[c+q*r,cy+sin(a)*r,z]:[c+q*cos(a)*r,h,z]
          const base=(a)=>p(a,0,z)
          // Lower quadrant meets the side jamb. Above the springing,
          // vertical infill runs continuously up to the cornice.
          const u=a<0?0:pi*.5
          function fill(a,b){
            const end=(t)=>u===0?[c+q*r,cy+sin(t)*r,z]:[c+q*cos(t)*r,h,z]
            face(plaster,[base(a),base(b),end(b),end(a)],ivory)
          }
          if(a<0&&b>0){
            face(plaster,[base(a),base(0),cap(a)],ivory)
            face(plaster,[base(0),base(b),cap(b),cap(0)],ivory)
          }else fill(a,b)
          const sign=Math.sign(z),dz=sign*.272
          // Turn the raised stone foot up to the arch, down to its
          // spring at the pavement. The plaster stays behind the ashlar.
          if(a<-.549){
            const e=Math.min(b,-.549),zz=sign*.222
            face(stone,[p(a,0,zz),p(e,0,zz),[c+q*r,cy+sin(e)*r,zz],[c+q*r,cy+sin(a)*r,zz]],smoke)
          }
          face(stone,[p(a,0,sign*.252),p(b,0,sign*.252),p(b,.019,dz),p(a,.019,dz)],0x858880)
          face(stone,[p(a,.019,dz),p(b,.019,dz),p(b,.127,dz),p(a,.127,dz)],k)
          face(stone,[p(a,.127,dz),p(b,.127,dz),p(b,.148,sign*.249),p(a,.148,sign*.249)],0x888b81)
          face(stone,[p(a,.148,sign*.249),p(b,.148,sign*.249),p(b,.156,z),p(a,.156,z)],smoke)
          if(i%5===0&&i){
            const zz=sign*.273
            face(stone,[p(a,.019,zz),p(a+.0039,.019,zz),p(a+.0039,.127,zz),p(a,.127,zz)],0x64665f)
          }
        }
      }
    }
    const x=s*(end+2.13)*.5
    cap(f,x,0,h+.218,end-1.729,1.254,.338,'wall')
    box(c,2.963,.243,1.093,.508,.114,smoke)
    print(c,2.963,.305,1.017,.441,s<0?'入胜':'通幽')
    admissions(f,s)
    const wallX=s*end
    box(wallX,1.333,6.612,.369,2.666,13.193,ivory,plaster)
    box(wallX,.177,6.612,.456,.354,13.193,smoke)
    box(wallX,2.706,6.612,.568,.158,13.226,coal)
    box(wallX,2.838,6.612,.333,.117,13.226,smoke)
    stop(wallX,6.612,.456,13.193)
  }
  wood(3.652,1.846,.221,1.157,.427,.062,ebony)
  box(3.652,1.846,.255,1.112,.386,.016,0x74644e,f.sheet)
  print(3.652,1.846,.266,1.091,.365,'↑ 兰雪堂',false,.872)
  for(const side of pair)for(const end of pair)
    box(3.652+.563*side,1.846+.198*end,.254,.012,.012,.014,brass,f.sheet)
  stop(3.652,.228,1.157,.081)
  f.flush()
}

// The front grille sits 24 cm in front of its inner blind or cabinet.
// Neighbouring bays share a reveal post and a pitched overhanging eave.
function frontage(f,u,width,h,upper,seed){
  const {wood,face,box,print,plaster,bar}=f
  const bays=width>9.1?3:2,tone=seed()<.56?walnut:0x392821
  const second=upper>0,eave=second?upper:h,top=eave+.154
  const exterior=seed()<.65?0xe6e2d8:0xdad7c9
  const depth=6.82+seed()*.238
  const span=(width-.82)/bays
  const cocoa=seed()<.65?'前窗':'纱窗'
  const door=Math.floor(seed()*bays),shop=seed()<.74
  const finish=seed()<.54?0x514239:0x614235
  const awning=second&&seed()<.57
  const variation=Math.floor((u+100)*7.413)%5
  box(u,eave*.5,-depth/2-.551,width-.008,eave,depth,exterior,plaster)
  box(u,.143,-.348,width,.286,.513,0x71736e)
  box(u,.056,-.301,width,.112,.554,0x585e5a)
  for(const s of pair)box(u+s*(width-.414)*.5,eave*.5,-.415,.411,eave,.316,exterior,plaster)
  const gap=second?2:1
  for(let j=0;j<gap;j++){
    const lo=j?h+.232:.236,hi=j?eave-.737:h-.63
    const centre=(hi+lo)*.5,height=hi-lo
    wood(u,hi+.112,-.274,width-.12,.165,.466,tone)
    wood(u,hi+.237,-.237,width-.11,.055,.483,finish)
    if(j){
      box(u,h+.204,-.389,width-.303,.707,.338,exterior,plaster)
      wood(u,h+.46,-.196,width-.36,.087,.207,tone)
    }
    for(let i=0;i<bays;i++){
      const x=u+(i+.5-bays/2)*span,entry=i===door&&!j
      const head=j?hi-.048:hi-.152
      const doorSill=entry?.17:j?lo+.361:lo+.276+.055*variation
      const apron=entry?.748:doorSill
      const frame=(head+doorSill)*.5
      if(!entry){
        box(x,(doorSill+lo)*.5,-.377,span-.143,doorSill-lo,.377,exterior,plaster)
        box(x,doorSill-.066,-.302,span-.113,.132,.546,smoke)
      }
      wood(x,frame,-.47,span-.152,head-doorSill,.184,tone)
      if(entry&&!shop){
        for(let k=0;k<9;k++)wood(x+(k-4)*(span-.23)/9,frame,-.243,(span-.285)/9,head-doorSill,.302,k%2?finish:tone)
        for(const y of [.372,head-.117])wood(x,y,-.075,span-.19,.098,.083,tone)
      }else{
        const centreY=(head+apron)*.5,glassH=head-apron-.086,glassW=(span-.223)*.5
        const back=j?'楼窗':shop&&!entry&&(variation+i)%3===2?'格架':cocoa
        const grille=j?'回纹':entry?'方格':['直棂','回纹','方格','直棂','回纹'][variation]
        for(const s of pair){
          const c=x+s*glassW/2
          print(c,centreY,-.374,glassW,glassH,back,false,.914)
          print(c,centreY,-.136,glassW,glassH,grille)
          if(!j)wood(x+s*glassW*.5,centreY,-.12,.043,glassH+.04,.069,finish)
        }
        // Panel and rail widths stay constant across the buildings. The
        // studs of the door return into the recess to carry both sashes.
        wood(x,head-.044,-.257,span-.154,.106,.404,tone)
        wood(x,apron+.026,-.26,span-.137,.092,.408,tone)
        wood(x,head+(hi-head)*.5,-.297,span-.113,hi-head+.035,.218,finish)
        for(const sign of [-1,0,1])
          wood(x+sign*(span-.204)*.5,frame,-.221,sign?.082:.089,head-doorSill+.008,sign?.401:.341,sign?tone:finish)
        if(!j)wood(x,apron+.245,-.137,span-.227,.047,.089,tone)
        if(entry)for(const sign of pair){
          const a=x+sign*span*.234
          wood(a,.467,-.247,span*.441,.547,.293,finish)
          wood(a,.432,-.089,span*.392,.293,.043,tone)
          wood(x+sign*.098,1.049,-.078,.047,.286,.035,brass)
          for(const dy of [-.126,.126])wood(x+sign*.098,1.049+dy,-.109,.046,.053,.064,0x745135)
        }
      }
      wood(x-span*.5,centre,-.237,.139,height+.145,.441,tone)
      if(i===bays-1)wood(x+span*.5,centre,-.237,.139,height+.145,.441,tone)
      if(!j){
        box(x-span*.5,.278,-.195,.173,.236,.373,0x848276)
        if(i===bays-1)box(x+span*.5,.278,-.195,.173,.236,.373,0x848276)
      }
    }
  }
  if(shop){
    const words=['茶坊','蘇繡','書畫','香鋪','糕團','扇莊']
    const title=words[Math.floor(seed()*words.length)]
    const x=u+(door+.5-bays/2)*span
    const w=1.286+variation*.071
    wood(x,h-.437,-.138,w+.066,.525,.361,ebony)
    print(x,h-.437,.047,w,.476,title)
    for(const s of pair){
      wood(x,h-.437+.257*s,.037,w+.087,.039,.047,finish)
      const p=x+s*1.133
      wood(p,h-.176,.013,.081,.081,.724,walnut)
      f.lamp(p,h-.201,.296,.745,false)
    }
  }
  if(awning){
    wood(u,h+.136,.104,width-.062,.123,1.014,walnut)
    face(f.tiles,[[u-width/2,h,.679],[u+width/2,h,.679],[u+width/2,h+.453,-.305],[u-width/2,h+.453,-.305]],0xefefeb,
        [0,0,width/1.59,0,width/1.59,.628,0,.628])
    wood(u,h-.042,.63,width-.047,.094,.13,ebony)
    for(let i=0;i<=bays;i++){
      const a=u+(i-bays*.5)*span
      bar([a,h-.376,-.156],[a,h-.029,.559],.096,.107,finish)
    }
  }
  const rise=1.071+seed()*.49
  cap(f,u,-3.472,top,width-.144,8.592,rise)
  const n=Math.max(10,Math.round(width/.526))
  for(let j=0;j<n;j++){
    const p=(j+.5)/n-.5,x=u+p*(width-.177),t=2*abs(x-u)/(width-.144)
    const lift=.129*(t<=.5?t/32:T.MathUtils.lerp(1/64,1,2*t-1))
    bar([x,top-.193,-.542],[x,top-.291+lift,.765],.077,.094,j%3?tone:finish)
  }
  wood(u,eave-.207,.051,width-.206,.122,.171,ebony)
  wood(u,eave-.277,.034,width-.266,.039,.138,finish)
  for(let i=0;i<=bays;i++){
    const a=u+(i-bays*.5)*span
    bar([a,eave-.57,-.131],[a,eave-.196,.503],.116,.118,tone)
  }
  // A capped, plastered fire wall closes each party joint. Its slopes
  // follow the actual ridge height, including the variable storey pitch.
  const x=u+width*.5-.089
  box(x,eave-.264,-3.651,.169,1.024,7.127,exterior,plaster)
  for(const s of pair){
    const z=-3.472+s*3.119
    for(const dx of pair){
      const a=x+dx*.086
      face(plaster,[[a,top-.04,z],[a,top-.04,-3.472],[a,top+rise+.173,-3.472]],exterior)
    }
    bar([x,top+.094,z],[x,top+rise+.206,-3.472],.161,.231,coal)
  }
}

function street(batch,alongZ){
  const r=rng(alongZ?199103:517732)
  const a=alongZ?-63:-129,b=alongZ?122.4:199,range=b-a
  const blocks=Math.round(range/61),width=range/blocks
  for(let i=0;i<blocks;i++){
    const c=a+(i+.5)*width
    const f=alongZ?batch('东巷民居 '+(i+1),194.034,c,-pi/2):batch('东北街坊 '+(i+1),c,122.034,pi)
    const count=Math.round(width/(9+r()*3))
    const w=width/count
    let cursor=-width/2
    for(let j=0;j<count;j++){
      const next=j===count-1?width/2:(j+1-count/2)*w+(r()-.5)*1.998
      const low=3.33+r()*.441,high=r()<.564?low+2.629+r()*.512:0
      frontage(f,(cursor+next)*.5,next-cursor,low,high,r)
      cursor=next
    }
    f.stop(0,-1.561,width,3.12)
    f.flush()
  }
}

function plantings(batch,world){
  const trees=[],rand=rng(622148)
  function tree(f,x,z,h,w,pine=false,court=false){
    const {box,stop}=f
    const d=court?3.114:1.651,t=court?.323:.122,thick=court?.217:.156
    trees.push({kind:pine?'Pine':'Grove',x,z,height:h,width:w,yaw:rand()*2*pi,
      color:[0xf1ebd5,0xe3e7bf,0xf6f4d3,0xcadfbf][Math.floor(rand()*4)]})
    world.circle(x,z,h*(pine?.049:.035))
    const rim=d+(court?.054:0)
    stop(x,z,rim,rim)
    box(x,t*.444,z,d-thick,t*.888,d-thick,0x51463d)
    if(!court){
      const k=d*.5-thick+.018,y=t+.0016
      f.paint('树篦',[[x-k,y,z+k],[x+k,y,z+k],[x+k,y,z-k],[x-k,y,z-k]])
    }
    for(const s of pair){
      box(x+s*(d-thick)/2,t*.5,z,thick,t,d,smoke)
      box(x,t*.5,z+s*(d-thick)/2,d-2*thick,t,thick,0x8c8e83)
      if(court){
        box(x+s*(d-thick)/2,t,z,thick+.054,.072,d+.054,limestone)
        box(x,t,z+s*(d-thick)/2,d-2*thick-.054,.072,thick+.054,limestone)
      }
    }
  }
  function bench(f,x,z){
    f.stop(x,z,1.892,.578)
    for(const side of pair){
      f.box(x+side*.684,.198,z,.223,.396,.516,smoke)
      f.wood(x+side*.684,.385,z,.124,.109,.557,ebony)
    }
    for(let j=-2;j<=2;j++)f.wood(x,.462,z+.103*j,1.891,.067,.088,j%2?walnut:0x604437)
  }
  const south=batch('东北街 · 石池与木凳',0,0)
  for(const [i,x] of [-119,-104,-87,-69,-53,-33,-17,1,12,32,48,65,78,94,109,122,139,158,176].entries()){
    const z=111.53+rand()*1.381
    tree(south,x,z,7.8+rand()*1.8,.689+rand()*.154)
    if(i%3===1||x===94)bench(south,x+(x===78?-2.414:2.414),z)
  }
  for(const x of [-98,-61,-28,6,37,58,72,102,131,166,181]){
    tree(south,x,119.758,6.5+rand(),.481+rand()*.082)
  }
  south.flush()
  const east=batch('东巷 · 行道树',0,0)
  for(const z of [-54,-37,-24,-9,6,21,34,52,65,78,93,106]){
    tree(east,187.07,z,7.844+rand()*1.26,.594+rand()*.143)
  }
  east.flush()
  const entry=batch('前庭 · 石池',0,0)
  tree(entry,76.766,99.77,6.337,.66,true,true)
  tree(entry,95.307,99.112,8.73,.618,false,true)
  for(const x of [76.766,95.307])bench(entry,x,102.8)
  courtGardens(entry,trees,world)
  entry.flush()
  return trees
}

function directions(batch){
  function post(f,x,z,titles){
    const east=titles.length===1,w=east?1.194:1.136
    const width=east?.324:.347,depth=east?.324:.359
    f.stop(x,z,east?1.194:1.143,east?.324:.36)
    f.box(x,.035,z,width,.07,depth,0x484d48)
    f.box(x,.157,z,width-.019,.186,depth-.021,smoke)
    f.box(x,.257,z,width-.036,.036,depth-.044,0x939387)
    f.box(x,.3,z,.192,.067,.183,0x44463f)
    f.wood(x,1.274,z,.116,1.949,.117,walnut)
    f.wood(x,.387,z,.135,.127,.138,ebony)
    f.wood(x,.46,z,.139,.022,.141,0x907149)
    for(const [i,title] of titles.entries()){
      const y=(east?1.931:1.944)-i*.469
      f.wood(x,y,z+.068,w,.443,.087,walnut)
      f.wood(x,y,z+.113,w-.035,.404,.017,0x786248)
      f.print(x,y,z+.125,w-.069,.382,title,false,.895)
      for(const s of pair){
        f.wood(x,y+s*.197,z-.024,.284,.041,.107,0x564035)
        for(const b of pair)f.wood(x+s*(w*.5-.021),y+b*.194,z+.119,.012,.014,.012,0xa3824b)
      }
    }
    // Restrained cap and stepped water-shedding shoulder on the post.
    f.wood(x,2.209,z,.174,.048,.174,ebony)
    f.wood(x,2.234,z,.19,.012,.191,0x967749)
    f.box(x,2.263,z,.226,.047,.226,0x6d7168)
    for(const s of pair){
      const peak=[x,2.335,z]
      f.face(f.stone,[[x-.113,2.286,z+s*.113],[x+.113,2.286,z+s*.113],peak],0x99988c)
      f.face(f.stone,[[x+s*.113,2.286,z-.113],[x+s*.113,2.286,z+.113],peak],0x99988c)
    }
  }
  const f=batch('东北街 · 路引',0,0)
  for(const [x,z,left,right] of [[12,109.355,'东北街','正门 →'],[75.32,109.67,'← 南出口','东北街'],
    [96.68,109.67,'东北街','东出口 →'],[181.41,109.132,'← 正门','东出口 →']])
    post(f,x,z,[left,right])
  f.flush()
  const e=batch('东巷 · 路引',185.667,47.465,pi/2)
  post(e,0,0,['← 正门'])
  e.flush()
}

export function estateGates(scene,world,lamps){
  const batch=workshop(scene,streetBed(scene,world),lamps)
  portal(batch,'拙政园正门',86,108,0,true)
  portal(batch,'南出口',20,108,0)
  portal(batch,'东出口',184,43,pi/2)
  court(batch)
  street(batch,false)
  street(batch,true)
  directions(batch)
  return plantings(batch,world)
}
