import {paintPaving} from './paving-pixels.js'

self.onmessage=event=>{
  const painted=paintPaving(event.data)
  self.postMessage(painted,painted.map(view=>view.buffer))
}
