import {estateBuildings} from './estate.js'

// Both the camera in the capture tool and the shader use these optical
// centres. Each recorded environment contains the garden outside that hall.
const extra=[
  ['lanxue',3.57],['shuxiang',3.6],['tingyu',3.27],['haitang',3.23],
  ['linglong',3.42],['canglang',3.12],['liuting',3.35],['daoying',3.39,6.63]
]
export const panes=[
  ['远香堂',5,22,2.10,3.62],['卅六鸳鸯馆',-54,17,2.10,3.68],
  ['见山楼',-21,-25,3.15,3.08,6.84],['香洲',-25,13,2.10,2.97,5.58],
  ...extra.map(([id,h,top])=>{
    const {x,z,name}=estateBuildings.find(o=>o.id===id)
    return [name,x,z,top?2.95:2.1,h,top]
  })
]
export const layout=[3,4]
const n=v=>Number(v).toFixed(3)

// Each physical pane selects the nearest optical centre, including the
// upper screens of the two-storey buildings. Offsets stay in world metres.
export function lookup(expanded){
  const cols=expanded?layout[0]:2,rows=expanded?layout[1]:2
  const choices=expanded?panes:panes.slice(0,4)
  const lines=choices.map(([,x,z,y,h,top],i)=>`
    {
      vec3 eye=vec3(${n(x)},${n(y)},${n(z)});
      vec2 delta=vLampWorld.xz-eye.xz;
      float radiusSq=dot(delta,delta);
      if(radiusSq<best){
        probe=eye;
        tile=vec2(${n(i%cols)},${n(Math.floor(i/cols))});
        eave=${top?'vLampWorld.y<'+n(h+.21)+'?'+n(h)+':'+n(top):n(h)};
        best=radiusSq;
      }
    }`)
  return `
    vec3 probe=vec3(0.);
    float eave=3.,best=1.e6;
    vec2 tile=vec2(0.);
    vec2 sheet=vec2(${n(cols)},${n(rows)});
    ${lines.join('\n')}`
}
