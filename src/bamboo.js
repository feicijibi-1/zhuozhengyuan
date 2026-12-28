import * as T from 'three'

// A tapering internode with a flared collar and the lip of a shed sheath.
// UV height follows the shaft, not the row index of the lathed profile.
export function internode(){
  const section=[
    [1,-.5],[.964,.315],[1.016,.435],[1.07,.452],
    [1.042,.468],[.963,.5]
  ]
  const g=new T.LatheGeometry(section.map(([x,y])=>new T.Vector2(x,y)),8)
  const uv=g.getAttribute('uv'),pos=g.getAttribute('position')
  for(let i=0;i<pos.count;i++){
    const y=pos.getY(i),u=uv.getX(i)
    const irregularity=Math.sin(u*Math.PI*2)*.006+Math.sin(u*Math.PI*6)*.003
    const t=y>.42&&y<.49?irregularity:0
    pos.setY(i,y+t)
    uv.setY(i,y+.5)
  }
  return g
}

export function bambooSkin(){
  // Subtle natural bamboo wax sheen (slightly smoother culm surface).
  const material=new T.MeshStandardMaterial({roughness:.44})
  material.name='毛竹 · 竹青与箨痕'
  material.customProgramCacheKey=()=>'bamboo-bloom-v1'
  material.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec3 vNode;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>',`#include <begin_vertex>
      vNode=vec3(uv, dot(instanceMatrix[3].xyz,vec3(1.37,2.21,-1.66))); `)
    shader.fragmentShader=`
      varying vec3 vNode;
      float grainCell(vec2 p){
        vec3 x=fract(p.xyx*vec3(.171,.271,.314));
        x+=dot(x,x.yzx+34.457);
        return fract((x.x+x.y)*x.z);
      }
      float fiber(vec2 p,float period){
        vec2 a=floor(p),f=fract(p);
        f=f*f*(3.-2.*f);
        float b=mod(a.x,period),c=mod(a.x+1.,period);
        return mix(mix(grainCell(vec2(b,a.y)),grainCell(vec2(c,a.y)),f.x),
                   mix(grainCell(vec2(b,a.y+1.)),grainCell(vec2(c,a.y+1.)),f.x),f.y);
      }
    `+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      float h=vNode.y,s=vNode.z;
      float v=vNode.x+.0019*sin(h*4.+s);
      float fleck=fiber(vec2(v*33.,h*22.+s),33.);
      float age=fiber(vec2(v*7.,h*1.57+s),7.);
      float wax=fiber(vec2(v*82.,h*2.1+s),82.);
      float strand=fiber(vec2(v*224.,h*.9+s),224.);
      float fine=1.-smoothstep(.003,.015,fwidth(v));
      float ridge=1.-smoothstep(.004,.017+fwidth(h),abs(h-.95));
      float scar=1.-smoothstep(.003,.019+fwidth(h),abs(h-.978));
      float powder=smoothstep(.56,.948,h)*(1.-smoothstep(.936,.982,h));
      float lightness=.78+.33*age+.13*fleck+.2*(wax-.5)*fine+.15*(strand-.5)*fine;
      diffuseColor.rgb*=lightness*vec3(.92+.26*age,1.,1.06-.12*age);
      // Slightly crisper powdery white node bloom ring seen on mature Suzhou moso bamboo.
      diffuseColor.rgb+=vec3(.115,.11,.078)*powder*(.18+age*.48);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.24,.215,.088),ridge*(.45+.42*fleck));
      diffuseColor.rgb*=1.-.56*scar;
    `)
  }
  return material
}
