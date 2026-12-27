// Floor contact is integrated in world metres and uploaded as a single R8
// texture. Keep the extents shared by the browser shader and the offline
// packer. Coordinates are x, z, width, depth and destination u, v (metres).
export const contactAtlas={
  width:64,height:74,scale:64,
  tiles:[
    [-36,-7,42,13,0,0],    // central bridge and hexagonal pavilion
    [-5,13,20,16,23,15],   // south hall
    [-29,6,23,20,0,15],    // Xiangzhou and the covered bridge
    [-30,-32,18,14,0,35],  // Jianshan
    [-64,9,20,16,23,31],   // west hall
    [5,-33,7,20,43,0],     // north bridge
    [34,8,9,7,43,20],      // east terrace, threshold and Wuzhu
    [6,-11,5,3,43,29],      // island stream
    [59,-3,38,9,18,47],
    [69,-27,16,10,48,27],
    [-105,21,12,10,50,0],
    [-115,-17,12,10,50,10],
    [-83,-37,12,10,43,37],
    [78,74,16,10,0,49],
    [62,31,12,8,16,56],
    [10,70,14,10,28,56],
    [-71,-23,4,21,56,37],
    [13,51,12,10,42,56],
    [-103,4,8,10,54,58],
    [126,51,4,20,60,37],
    [-88,19,8,8,0,59],
    [-20,35,12,8,8,64],
    [144,-13,8,8,20,64],
    [28,62,12,8,28,66],
    [-51,36,8,8,40,66]
  ]
}

const vec=(u,v)=>'vec2('+u.toFixed(1)+','+v.toFixed(1)+')'
const {width,height,tiles}=contactAtlas
// Guard strips around each platform protect the filtered edges. Surfaces
// outside all platforms use the centre of an empty region of the atlas.
export const contactUV=[
  'vec2 platformUV(vec2 p){',
  ...tiles.map(([x,z,w,d,u,v])=>
    '  if(all(lessThan(abs(p-'+vec(x+w/2,z+d/2)+'),'+vec(w/2,d/2)+'))) return (p+'+vec(u-x,v-z)+')/'+vec(width,height)+';'),
  '  return vec2(62.,12.)/'+vec(width,height)+';',
  '}'
].join('\n')
