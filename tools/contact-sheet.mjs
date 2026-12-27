import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright-core'

const dir = process.argv[2]
const out = process.argv[3] || join(dir, 'contact_sheet.jpg')
const cols = Number(process.argv[4] || 4)
const files = readdirSync(dir)
  .filter(f => /\.(jpg|png)$/i.test(f) && !f.startsWith('contact_'))
  .sort()

if (!files.length) throw new Error('No images in ' + dir)

const tileW = 480, tileH = 270
const pages = Math.ceil(files.length / (cols * 4))
const perPage = cols * 4

const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
})
try {
  const page = await browser.newPage({ viewport: { width: cols * tileW, height: 4 * (tileH + 24) } })
  for (let p = 0; p < pages; p++) {
    const slice = files.slice(p * perPage, (p + 1) * perPage)
    const rows = Math.ceil(slice.length / cols)
    await page.setViewportSize({ width: cols * tileW, height: rows * (tileH + 24) })
    const cards = slice.map(f => {
      const ext = f.endsWith('.png') ? 'png' : 'jpeg'
      const b64 = readFileSync(join(dir, f)).toString('base64')
      const name = f.replace(/\.(jpg|png)$/i, '')
      return `<figure><img src="data:image/${ext};base64,${b64}"><figcaption>${name}</figcaption></figure>`
    }).join('')
    await page.setContent(`<!doctype html><html><head><style>
      body{margin:0;background:#111;font-family:monospace;color:#eee}
      main{display:grid;grid-template-columns:repeat(${cols},${tileW}px)}
      figure{margin:0;position:relative;border:1px solid #222}
      img{display:block;width:${tileW}px;height:${tileH}px;object-fit:cover}
      figcaption{height:22px;line-height:22px;padding:0 6px;font-size:13px;background:#181818}
    </style></head><body><main>${cards}</main></body></html>`)
    const dest = pages === 1 ? out : out.replace(/\.jpg$/i, `_${p + 1}.jpg`)
    await page.screenshot({ path: dest, quality: 88 })
    console.log('Wrote', dest, `(${slice.length} images)`)
  }
} finally {
  await browser.close()
}
