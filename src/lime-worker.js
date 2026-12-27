import {makeLimeField} from './lime-field.js'

const field=makeLimeField()
self.postMessage(field,[field.buffer])
