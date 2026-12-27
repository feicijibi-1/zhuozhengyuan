import { defineConfig } from 'vite'

export default defineConfig({
  server:{
    port:5186,host:'127.0.0.1',
    // File handles can still be exclusive during a Blender export on Windows.
    // Poll instead of opening a handle on a new asset. Keep public files
    // indexed so new model and field names work without restarting Vite.
    watch:{
      ignored:['**/*.zip','**/*.blend*','**/screens/**','**/public/pond-entry.jpg'],
      usePolling:process.platform==='win32',interval:512,binaryInterval:960,
      awaitWriteFinish:{stabilityThreshold:240,pollInterval:80}
    }
  },
  preview:{port:4173,host:'127.0.0.1'},
  build:{
    target:'es2022',
    rollupOptions:{output:{
      manualChunks(id){
        if(id.endsWith('/three/build/three.core.js'))return 'three-core'
        if(id.endsWith('/three/build/three.module.js'))return 'three-webgl'
        if(id.includes('/three/examples/jsm/'))return 'three-extras'
      }
    }}
  }
})
