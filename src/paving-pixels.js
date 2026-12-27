// Kept independent of Three.js so the worker only starts the pixel kernel.
// Use the same LCG as textures.js to preserve every generated stone.
function rng(seed){
  return ()=>{seed=(1664525*seed+1013904223)>>>0;return seed/4294967296}
}

const clamp=x=>Math.min(1,Math.max(0,x))

// Read a 2.65 m stretch of the path into a pair of 27 cm inlay beds. Small
// polished stones sit in darker grit, between narrow courses of fired brick.
// Relief and reflected light follow the same irregular pebble perimeters.
function inlay(albedo,normal,grain,side) {
  const r=rng(side?8109:50416)
  const span=1024,rows=104
  const at=(x,y)=>((x&1023)+(side?1023-y:y)*span)*4
  const height=new Float32Array(span*rows)
  const occupied=new Uint8Array(span*rows)
  const n=(x,y)=>(x&1023)+y*span
  function pebble(cx,cy,a,b,tone,angle,warm) {
    const c=Math.cos(angle),s=Math.sin(angle)
    const radius=Math.ceil(Math.max(a,b)*1.14)
    const odd=.18*r()-.09,shave=.23*r()-.12
    for(let y=Math.max(12,Math.floor(cy-radius));y<=Math.min(rows-13,cy+radius);y++){
      for(let x=Math.floor(cx-radius);x<=cx+radius;x++){
        const u=((x-cx)*c+(y-cy)*s)/a,v=((y-cy)*c-(x-cx)*s)/b
        const d=u*u*(1+odd*u)+v*v*(1+shave*u)
        if(d>1.2)continue
        const j=n(x,y),k=at(x,y)
        occupied[j]=1
        const shine=Math.sqrt(Math.max(0,1-d))
        const alpha=clamp((1.08-d)*b*1.6)
        const body=tone*(.7+.33*shine+.037*u)+(grain[k+1]-166)*.47
        albedo[k]+=alpha*(body+warm-albedo[k])
        albedo[k+1]+=alpha*(body-albedo[k+1])
        albedo[k+2]+=alpha*(body-6-warm*.81-albedo[k+2])
        height[j]=Math.max(height[j],shine*(.43+.155*b))
      }
    }
  }
  for(let y=12;y<rows-12;y++)for(let x=0;x<span;x++){
    const k=at(x,y),t=50+(grain[k]-142)*.61
    albedo[k]=t
    albedo[k+1]=t+1
    albedo[k+2]=t-5
  }

  // A broken sprig of plum blossom: five differently turned petals, two
  // glaucous leaves, and a node or a bud at the end of each stem.
  const centres=Array.from({length:6},(_,i)=>[82+i*span/6+r()*34-17,44+r()*16])
  for(const [i,[x,y]] of centres.entries()){
    const phase=r()*Math.PI
    const size=.8+r()*.26
    const shade=162+r()*53
    pebble(x,y,6.1,6.7,137+r()*28,phase,20)
    for(let j=0;j<5;j++){
      const a=phase+j*2*Math.PI/5+r()*.13
      const radius=19*size
      const b=phase+(j+.54)*2*Math.PI/5
      pebble(x+radius*Math.cos(a),y+radius*Math.sin(a),
        size*(10+r()*2),size*(7.8+r()*2),shade+r()*19,a+.19*r(),2+r()*8)
      pebble(x+26*Math.cos(b),y+26*Math.sin(b),6.7,4,101+r()*24,b-.23,1)
    }
    const stop=centres[(i+1)%6][0]+(i===5?span:0)
    const odd=i%2?1:-1
    const count=Math.floor((stop-x-72)/14)
    for(let j=0;j<=count;j++){
      const t=j/count,p=x+37+(stop-x-74)*t
      const q=52+odd*9*Math.sin(2*Math.PI*t+phase)
      const turn=.45*odd*Math.cos(2*Math.PI*t+phase)
      pebble(p,q,6,3.3,139+r()*40,turn,6)
      if(j===2||j===count-2){
        const d=odd*(j===2?-1:1)
        pebble(p+3,q+d*16,11,5.1,154+r()*39,d*.74,1)
        pebble(p-11,q+d*11,7,4,126+r()*33,-d*.96,0)
      }else if(j===Math.floor(count*.5)&&i%3===1){
        // Smaller side bud retained only on a few sprigs.
        pebble(p+1,q+odd*11,7,2.8,142,odd*1.1,3)
        pebble(p+4,q+odd*21,6.7,4,192,odd*1.53,10)
        pebble(p-3,q+odd*18,5,3.5,116,odd*.62,2)
      }
    }
  }
  // Pack the gaps in two passes. The secondary cobbles are only 1–3 cm.
  for(let i=0;i<3400;i++){
    const x=Math.floor(r()*span),y=16+Math.floor(r()*72)
    const w=i<760?4:2
    if(occupied[n(x,y)]||occupied[n(x-w,y)]||occupied[n(x+w,y)]||
       occupied[n(x,y-w)]||occupied[n(x,y+w)])continue
    pebble(x,y,w*(1.08+.76*r()),w*(.73+.29*r()),63+r()*46,r()*Math.PI,r()*9-4)
  }
  for(let y=12;y<rows-12;y++)for(let x=0;x<span;x++){
    const k=at(x,y)
    const dx=(height[n(x-1,y)]-height[n(x+1,y)])*.31
    const dy=(height[n(x,y+1)]-height[n(x,y-1)])*(side?-.31:.31)
    const strength=127/Math.hypot(1,dx,dy)
    normal[k]=128+dx*strength+(grain[k]-155)*.081
    normal[k+1]=128+dy*strength+(grain[k+1]-155)*.083
    normal[k+2]=128+strength
  }
}

function grout(path,grain){
  // Find the darker recesses of the laid bricks in the colour scan itself.
  // Leave the worn walking line cleaner than the less travelled shoulders.
  for(let y=104;y<920;y++)for(let x=0;x<1024;x++){
    const k=4*(x+y*1024)
    const shade=clamp((Math.abs(y-512)-83)/292)
    const deposit=clamp((132-path[k+1])/43)
    const clump=clamp((163-grain[k+1])*.055+.36)
    const spot=clump*deposit*(.37+.63*shade)
    path[k]=path[k]*(1-.083*shade)-spot*12
    path[k+1]=path[k+1]*(1-.064*shade)+spot*5
    path[k+2]=path[k+2]*(1-.104*shade)-spot*23
  }
}

// The scan contains three long flags. Read only the intact middle of each
// stone. Blend strips in both directions to remove the photographed joints
// before applying a new one-to-one metric projection on deck and piers.
function graniteSkin(diffuse,relief){
  const size=1536,n=size*size
  const base=diffuse.slice(),norm=relief.slice()
  const s=rng(44810)
  const dx=new Float32Array(size),dy=new Float32Array(size),shade=new Float32Array(size)
  const slow=t=>t*t*(3-2*t)
  function strip(row,y){
    const stripe=[0,2,1,0][row],reverse=row===1||row===3,mirror=row===2||row===3
    const start=4*size*(stripe*512+(mirror?479-y:32+y))
    const sign=reverse?-1:1,flip=mirror?-1:1
    for(let x=0;x<size;x++){
      const a=80+Math.floor(x*5/6)
      const j=start+(reverse?1535-a:a)*4
      let h=base[j+1],u=norm[j]-128,v=norm[j+1]-128
      if(x<144){
        const b=j+sign*5120,t=slow(x/144)
        h=base[b+1]+(h-base[b+1])*t
        u=norm[b]-128+(norm[j]-norm[b])*t
        v=norm[b+1]-128+(norm[j+1]-norm[b+1])*t
      }
      shade[x]=h
      dx[x]=sign*u
      dy[x]=flip*v
    }
  }
  const previous=[shade.slice(),dx.slice(),dy.slice()]
  for(let y=0;y<size;y++){
    const stripe=Math.floor(y/384),row=y%384
    const t=slow(Math.min(1,row/64))
    if(row<64){
      strip((stripe+3)&3,row+384)
      previous[0].set(shade)
      previous[1].set(dx)
      previous[2].set(dy)
    }
    strip(stripe,row)
    for(let x=0;x<size;x++){
      const i=4*(y*size+x)
      const light=previous[0][x]*(1-t)+shade[x]*t
      const c=177+(light-176)*.76+9*(s()-.5)
      diffuse[i]=c+1
      diffuse[i+1]=c
      diffuse[i+2]=c-2
      relief[i]=128+.74*(previous[1][x]*(1-t)+dx[x]*t)
      relief[i+1]=128+.74*(previous[2][x]*(1-t)+dy[x]*t)
    }
  }

  // Mica cleaves into darker splinters. Quartz and feldspar have slightly
  // convex, lighter grains. The same outline controls colour and relief.
  const pits=new Float32Array(n)
  function crystal(x,y,radius,length,skew,light,warm,depth){
    const xmin=Math.floor(x-length-radius),xmax=Math.ceil(x+length+radius)
    const ymin=Math.floor(y-radius),ymax=Math.ceil(y+radius)
    for(let a=ymin;a<=ymax;a++){
      const v=(a-y)/radius
      for(let b=xmin;b<=xmax;b++){
        const u=(b-x-(a-y)*skew)/length,d=u*u+v*v
        if(d>=1.15)continue
        const p=((a+size)%size)*size+(b+size)%size
        const i=4*p,blend=clamp((1.05-d)*1.6)*(.52+.33*s())
        const l=light+23*(s()-.5)
        diffuse[i]+=(l+warm-diffuse[i])*blend
        diffuse[i+1]+=(l-diffuse[i+1])*blend
        diffuse[i+2]+=(l-warm-diffuse[i+2])*blend
        pits[p]=depth*blend
      }
    }
  }
  for(let j=0;j<124000;j++){
    const x=Math.floor(s()*size),y=Math.floor(s()*size)
    const grain=s(),mica=grain<.49,ochre=grain>.84
    const a=.46+1.36*s()**2,b=a*(.8+.88*s())
    const warmth=ochre?18+12*s():mica?2+6*s():1-6*s()
    const value=mica?30+77*s():ochre?118+51*s():210+40*s()
    const tilt=s()*1.85-.91
    crystal(x,y,a,b,tilt,value,warmth,mica?-22:14)
    if(mica&&s()<.27)crystal(x+1.52*b,y+a*tilt,a*.7,b*.81,tilt,value+17,warmth,-17)
  }
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const j=x+y*size,i=4*j
    const u=relief[i]-128+pits[x===0?j+size-1:j-1]-pits[x===size-1?j-size+1:j+1]
    const v=relief[i+1]-128+pits[y===size-1?x:j+size]-pits[y===0?j+n-size:j-size]
    const z=127/Math.sqrt(127*127+u*u+v*v)
    relief[i]=128+u*z
    relief[i+1]=128+v*z
    relief[i+2]=128+127*z
  }
}

export function paintPaving([path,relief,flag,skin,grain]){
  for(const side of [0,1])inlay(path,relief,grain,side)
  grout(path,grain)
  graniteSkin(flag,skin)
  return [path,relief,flag,skin]
}
