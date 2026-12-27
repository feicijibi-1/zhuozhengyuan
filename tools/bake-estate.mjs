import {createServer} from 'vite'
const server=await createServer({logLevel:'error',server:{host:'127.0.0.1',port:5327,watch:null,hmr:false}})
await server.listen()
try{
  process.env.URL=server.resolvedUrls.local[0].replace(/\/$/,'')
  if(process.argv.includes('--sound'))await import('./sound-field.mjs')
  else if(process.argv.includes('--floor'))await import('./floor-light.mjs')
  else if(process.argv.includes('--glass'))await import('./reflections.mjs')
  else await import('./shelter.mjs')
}finally{await server.close()}
