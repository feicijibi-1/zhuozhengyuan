import { rng } from './textures.js'

const pair=[-1,1],{cos,sin,PI:pi}=Math
const walnut=0x593629,ebony=0x33231c

// Long edges are horizontal. A single local basis keeps the bevels, glass,
// paper and bezel in contact as the tilt of a counter accessory changes.
function tablet(f,x,y,z,w,h,d,angle,tone,word,border=.002){
  const sn=sin(angle),cs=cos(angle),m=f.sheet
  const at=(u,v,k)=>[x+u,y+v*cs+k*sn,z-v*sn+k*cs]
  const ring=(size,depth)=>[[-1,-1],[1,-1],[1,1],[-1,1]].map(([a,b])=>at(a*(w/2-size),b*(h/2-size),depth))
  const edge=Math.min(d*.21,.006)
  const base=ring(0,-d*.5),rim=ring(0,d*.5-edge),front=ring(edge,d*.5)
  for(let i=0;i<4;i++){
    const j=(i+1)%4
    f.face(m,[base[i],base[j],rim[j],rim[i]],tone,null,.81)
    f.face(m,[rim[i],rim[j],front[j],front[i]],tone,null,1.12)
  }
  f.face(m,base,tone,null,.73)
  f.face(m,front,tone)
  if(word)f.paint(word,ring(border,d*.5+.00135))
}

function reader(f,x,z){
  const {box,sheet,bar}=f
  box(x,1.061,z-.034,.366,.016,.325,0x191e1c,sheet)
  box(x,1.088,z-.035,.342,.041,.309,0x2d3534,sheet)
  box(x,1.111,z-.038,.323,.008,.287,0x454f4b,sheet)
  box(x,1.121,z-.071,.167,.022,.134,0x24292a,sheet)
  bar([x,1.113,z-.084],[x,1.305,z-.052],.118,.077,0x2e3231)
  box(x,1.299,z-.042,.196,.059,.067,0x161c1b,sheet)
  tablet(f,x,1.301,z,.316,.212,.064,.525,0x272b2a,'检票面',.023)
  box(x,1.121,z+.071,.094,.011,.016,0x17201d,sheet)
  box(x,1.127,z+.072,.065,.003,.007,0x5c8c72,sheet)
}

function brochures(f,x,z,side){
  const {wood,box,sheet}=f
  const foot=1.053
  box(x,foot+.006,z,.334,.012,.236,0x28221d,sheet)
  wood(x,foot+.019,z,.332,.021,.236,ebony)
  wood(x,foot+.084,z-.105,.329,.136,.022,walnut)
  wood(x,foot+.044,z+.106,.329,.046,.019,walnut)
  for(const s of pair){
    wood(x+.155*s,foot+.055,z,.018,.064,.188,walnut)
    wood(x+.155*s,foot+.083,z-.048,.018,.046,.087,walnut)
  }
  for(let j=0;j<6;j++){
    const tilt=.225+j*.036,p=x+side*.011*sin(j*4.6)
    const k=foot+.0275+.074*cos(tilt)+.009*sin(tilt)
    tablet(f,p,k,z-.068+j*.024,.261,.148,.018,tilt,
      j%2?0xb8b5a3:0xcfc8b9,'导览折页')
  }
  const a=x-.387*side
  box(a,foot+.009,z-.033,.257,.018,.139,0x9f9c89,sheet)
  for(let i=0;i<3;i++)
    tablet(f,a+.006*sin(i*3.8),foot+.022+i*.006,z-.026-.007*i,.265,.143,.006,pi/2,
       0xc9c1af,'导览折页')
}

export function admissions(f,s){
  const {wood,box,print,stop,sheet}=f
  const u=s*3.014,z=4.521
  stop(u,z,2.175,1.007)
  // Rebated plinths touch the pavement. The lower sill turns the corner
  // and carries the cabinet legs below the tongue-and-groove aprons.
  box(u,.025,z,2.119,.05,.965,0x323632)
  box(u,.083,z,2.098,.084,.924,0x4c514b)
  box(u,.129,z,2.066,.024,.9,0x717165)
  box(u,.144,z,2.026,.013,.857,0x242420)
  wood(u,.183,z,2.043,.069,.882,ebony)
  wood(u,.574,z,1.947,.761,.77,0x3f281e)
  wood(u,.935,z,2.039,.068,.861,ebony)
  box(u,.978,z,2.09,.033,.92,0x44433c)
  box(u,1.018,z,2.164,.07,.99,0x8e8c7e)
  // Break exact mirror symmetry between the west and east counters:
  // slightly shifted stack of leaflets, scanner offset, and subtle wood wear.
  const drift=s>0?.065:-.03
  for(const t of pair){
    const at=k=>z+t*k
    for(const a of pair){
      wood(u+a*.922,.55,at(.388),.123,.78,.095,ebony)
      wood(u+a*.933,.223,at(.388),.137,.063,.102,0x745342)
      wood(u+a*.933,.265,at(.388),.137,.019,.102,0x43332b)
      wood(u+a*.393,.557,at(.395),.053,.69,.063,ebony)
    }
    for(const y of [.252,.861]){
      wood(u,y,at(.407),1.79,.077,.048,ebony)
      wood(u+t*.962,y,z,.051,.077,.72,ebony)
      wood(u,y+(y<.5?.048:-.048),at(.402),1.716,.015,.034,0x694638)
    }
    for(let i=-6;i<=6;i++){
      const p=((i+6)*19+3+(t+1)*7+(s>0?5:0))%17
      wood(u+i*.132,.556,at(.384),.129,.525,.032,p<6?(s>0?0x563426:0x5c382a):p<13?0x573426:0x60392b)
    }
    for(let i=-2;i<=2;i++)
      wood(u+t*.969,.556,z+i*.131,.035,.526,.128,(i+(s>0?1:0))%2?0x5c392d:0x623c2e)
    box(u,.579,at(.414),.659,.329,.029,0x30261e,sheet)
    box(u,.579,at(.431),.622,.297,.012,0x856643,sheet)
    print(u,.579,at(.439),.607,.282,'检票',t<0,.8)
    for(const a of pair)for(const b of pair)
      box(u+a*.318,.579+b*.148,at(.431),.011,.011,.009,0xaa8650,sheet)
  }
  reader(f,u-s*.656+drift,z+.122+(s>0?-.045:.01))
  brochures(f,u+s*.704-drift*.8,z+s*.043+(s>0?.035:-.015),s)
}

// A narrow planting border occupies the blind feet of the screen walls.
// Mounts, stones, culms and rushes share the courtyard batches. The two
// taller trees framed by the round openings use the garden's tree assets.
function border(f,x,z,w,d){
  const {box,stop}=f
  const t=.128
  stop(x,z,w,d)
  box(x,.038,z,w-.012,.076,d-.012,0x484c45)
  box(x,.136,z,w-.059,.146,d-.059,0x85877d)
  box(x,.204,z,w-.021,.042,d-.021,0x5e625b)
  box(x,.227,z,w-1.94*t,.036,d-1.94*t,0x534a37)
  for(const s of pair){
    box(x+s*(w-t)/2,.245,z,t,.072,d,0x9d9e90)
    box(x,.245,z+s*(d-t)/2,w-2*t,.072,t,0xa5a699)
  }
}

// Limestone has deep, offset vertical grooves. Adjacent tips follow the
// same strata, but the outside shoulder and the vertical axis wander.
function peak(f,r,x,y,z,w,d,h,lean){
  const seed=r()*6.28,phase=r()*6.28
  const n=18,count=13,points=[],index=[]
  const profile=r()<.53?
    [.731,.851,.788,.931,.851,.712,.839,.949,.884,.822,.682,.553,.331]:
    [.803,.892,.924,.718,.711,.816,.895,.809,.886,.932,.916,.761,.431]
  const axis=t=>[x+lean*t+w*.118*sin(8*t+seed),z+d*.152*sin(6.3*t+phase)]
  for(let j=0;j<count;j++){
    const t=j/(count-1),[cx,cz]=axis(t)
    for(let i=0;i<n;i++){
      const a=2*pi*i/n+.215*t+.064*sin(8*t+phase)+.055*(r()-.5)
      const flutes=.151*sin(a*4+seed+t*.931)+.097*cos(a*7+phase-.6*t)
      const pocket=Math.max(0,sin(a*2+phase-1.4*t))**6*Math.max(0,cos(6.8*t+seed))**3
      const band=profile[j]*(.957+flutes+.087*sin(4*t+2*a+phase)-.297*pocket+.127*(r()-.5))
      const twist=.058*cos(a*2+phase+2*t)+.036*sin(3*a-seed+1.9*t)
      const y0=t-.047+twist*(1-.473*t)+.036*(r()-.5)
      const moss=.438*sin(a*3+phase+6*t)+.4*cos(a*2+seed+3*t)+.14*r()-.08+flutes*.523
      const lightness=.679+.241*t+flutes*.387-.177*pocket+.107*r()
      const tone=moss>.617?0x748157:moss>.404?0x868970:j>9?0x939588:j>2?0x858780:0x6c7064
      points.push([cx+w*band*cos(a),y+y0*h,cz+d*band*sin(a),tone,lightness])
      if(j){
        const p=(j-1)*n+i,q=(j-1)*n+(i+1)%n
        index.push(p,p+n,q,q,p+n,q+n)
      }
    }
  }
  const tip=points.length,[a,b]=axis(1)
  points.push([a,y+.973*h,b,0x8c9180,.924])
  for(let i=0;i<n;i++)index.push(tip-n+i,tip,tip-n+(i+1)%n)
  f.outcrop(points,index)
}

function lilyturf(f,r,x,y,z,scale){
  const start=r()*6.28
  for(let i=0;i<8;i++){
    const a=start+i*2.398+r()*.41
    const length=(.191+.194*r())*scale,height=(.244+.333*r())*scale
    const width=(.008+.016*r())*scale,bow=.705+r()*.599,lean=(r()-.5)*.144*scale
    const tint=[0x54672d,0x607339,0x354e25,0x768141][Math.floor(r()*4)]
    const at=(t,side)=>{
      const b=length*(.098+.902*t**1.39)
      const k=t*(1-t*t)*lean+side*width*(.27+.83*sin(t*pi))
      return [x+cos(a)*b-sin(a)*k,y+height*(1.739*t-bow*t*t)-Math.abs(side)*width*.366,z+sin(a)*b+cos(a)*k]
    }
    let left=at(0,-1),ridge=at(0,0),right=at(0,1)
    for(const t of [.358,.711]){
      const p=at(t,-1),q=at(t,0),v=at(t,1)
      f.face(f.herb,[left,ridge,q,p],tint,null,t-.01)
      f.face(f.herb,[ridge,right,v,q],tint,null,t+.149)
      left=p;ridge=q;right=v
    }
    const tip=at(1,0)
    f.face(f.herb,[left,ridge,tip],tint,null,.91)
    f.face(f.herb,[ridge,right,tip],tint,null,1.077)
  }
}

function bamboo(f,r,x,y,z,height){
  const at=(a,b,c)=>[x+a,y+b,z+c]
  const yaw=r()*6.28
  for(let i=0;i<5;i++){
    const k=yaw+i*2.399,h=height*(.564+r()*.436)
    const root=t=>at(cos(k)*(.146+.197*t*t),h*t,sin(k)*(.063+.083*t*t))
    for(let j=1;j<=5;j++){
      const p=root(j/5)
      const w=.026-j*.0024
      f.bar(root((j-1)/5),p,w,w,0x78834c)
      if(j<2)continue
      const a=yaw+.47*i+j*2.398,dz=.097*sin(a),dx=.245*cos(a)
      const extend=t=>[p[0]+dx*t,p[1]+.188*t,p[2]+dz*t]
      f.bar(p,extend(1),.008,.008,0x536933)
      for(let b=0;b<7;b++){
        const stem=extend(.426+.094*b),l=.188+.144*r(),ang=a+(b%2?-1:1)*r()*1.57
        const elevation=r()*.255-.164
        const node=(t,d)=>[stem[0]+l*t*cos(ang)-.024*d*sin(ang),
          stem[1]+elevation*t+.073*sin(t*pi)-.011*Math.abs(d),stem[2]+.36*l*t*sin(ang)+.024*d*cos(ang)]
        const mid=node(.41,0),end=node(1,0),tint=r()<.53?0x687a36:0x485e28
        for(const s of pair)f.face(f.herb,[stem,node(.41,s),end,mid],tint,null,s<0?.91:1.071)
      }
    }
  }
}

export function courtGardens(f,trees,world){
  const r=rng(647908)
  for(const s of pair){
    // The inner pair frames a clear view of Lanxue Hall. Keep shoots
    // below the wayfinding plate on the east wall.
    const a=86+s*3.507,b=95.531
    border(f,a,b,2.066,1.139)
    peak(f,r,a-.22*s,.224,b-.022,.318,.329,s<0?1.231:.843,-s*.134)
    peak(f,r,a+.228*s,.227,b-.115,.223,.218,s<0?.69:.96,s*.113)
    peak(f,r,a+.56*s,.218,b+.094,.235,.193,.467,-s*.039)
    for(let j=-3;j<=3;j++)lilyturf(f,r,a+j*.219,.234,b+.198,.638+.344*r())
    for(let k=-4;k<=4;k++)lilyturf(f,r,a+k*.181,.237,b+.269,.414+.194*r())
    for(const k of pair)lilyturf(f,r,a+.671*k,.233,b-.182,.999)
    const u=86+s*9.711
    border(f,u,b,2.936,1.11)
    bamboo(f,r,u+.324*s,.229,b-.043,s<0?1.985:2.356)
    peak(f,r,u-.516*s,.221,b,.434,.342,.786,s*.087)
    peak(f,r,u-.829*s,.219,b-.104,.271,.231,.427,-s*.067)
    for(let j=-5;j<=5;j++)lilyturf(f,r,u+j*.223,.237,b+.227,.356+.235*r())
    for(let j=-5;j<=5;j++)lilyturf(f,r,u+j*.215,.232,b+.163,.675+.443*r())
    const g=s<0?[76.766,99.77]:[95.307,99.112]
    for(let i=0;i<27;i++){
      const a=i*2*pi/27+1.91*s,c=.716+.351*r()
      lilyturf(f,r,g[0]+cos(a)*c,.275,g[1]+sin(a)*c,.772+r()*.414)
    }
    // The second row grows in soil beyond the circular openings. The
    // walking lane between the screen wall and the trunk remains clear.
    const [x,z]=s<0?[75.4,87.4]:[97.67,85.83]
    const h=s<0?5.982:6.284
    trees.push({kind:s<0?'Pine':'Grove',x,z,height:h,width:s<0?.789:.717,
      yaw:s*.982,color:s<0?0xe2e2c5:0xece9ca})
    world.circle(x,z,h*(s<0?.049:.035))
    for(const [dx,dz,w,d,height] of [[-.889,.101,.511,.409,1.281],[-.433,.343,.40,.289,.645],[.776,.013,.469,.331,.578]]){
      peak(f,r,x+s*dx,-.017,z+dz,w,d,height,.105*s)
      world.circle(x+s*dx,z+dz,w+.112)
    }
    for(let j=-7;j<=7;j++)lilyturf(f,r,x+j*.193,-.009,z+.478+.129*sin(j*1.412),.844+r()*.37)
  }
}
