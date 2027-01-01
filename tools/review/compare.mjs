// Compare two PNG screenshots: pixel difference and SSIM (luma, 8x8 windows).
//   node tools/review/compare.mjs a.png b.png [--diff out.png] [--json]
import { readFileSync, writeFileSync } from 'node:fs'
import { PNG } from 'pngjs'

const args = process.argv.slice(2)
const files = args.filter((a, i) => !a.startsWith('--') && args[i - 1] !== '--diff')
const diffIdx = args.indexOf('--diff')
if (files.length < 2) {
  console.error('usage: node tools/review/compare.mjs a.png b.png [--diff out.png] [--json]')
  process.exit(2)
}
const a = PNG.sync.read(readFileSync(files[0]))
const b = PNG.sync.read(readFileSync(files[1]))
if (a.width !== b.width || a.height !== b.height) {
  console.error('size mismatch: ' + a.width + 'x' + a.height + ' vs ' + b.width + 'x' + b.height)
  process.exit(2)
}
const { width: w, height: h } = a
const luma = (img) => {
  const out = new Float32Array(w * h)
  for (let i = 0; i < w * h; i++) {
    out[i] = 0.2126 * img.data[i * 4] + 0.7152 * img.data[i * 4 + 1] + 0.0722 * img.data[i * 4 + 2]
  }
  return out
}
const la = luma(a)
const lb = luma(b)
let changed = 0
let absSum = 0
const diff = new PNG({ width: w, height: h })
for (let i = 0; i < w * h; i++) {
  const d = Math.max(
    Math.abs(a.data[i * 4] - b.data[i * 4]),
    Math.abs(a.data[i * 4 + 1] - b.data[i * 4 + 1]),
    Math.abs(a.data[i * 4 + 2] - b.data[i * 4 + 2]),
  )
  absSum += d
  if (d > 8) changed++
  diff.data[i * 4] = d > 8 ? 255 : Math.round(la[i] * 0.3)
  diff.data[i * 4 + 1] = d > 8 ? 40 : Math.round(la[i] * 0.3)
  diff.data[i * 4 + 2] = d > 8 ? 40 : Math.round(la[i] * 0.3)
  diff.data[i * 4 + 3] = 255
}

function ssim(x, y) {
  const C1 = (0.01 * 255) ** 2
  const C2 = (0.03 * 255) ** 2
  const win = 8
  let total = 0
  let count = 0
  for (let by = 0; by + win <= h; by += win) {
    for (let bx = 0; bx + win <= w; bx += win) {
      let mx = 0
      let my = 0
      for (let j = 0; j < win; j++)
        for (let i = 0; i < win; i++) {
          mx += x[(by + j) * w + bx + i]
          my += y[(by + j) * w + bx + i]
        }
      const n = win * win
      mx /= n
      my /= n
      let vx = 0
      let vy = 0
      let cov = 0
      for (let j = 0; j < win; j++)
        for (let i = 0; i < win; i++) {
          const dx = x[(by + j) * w + bx + i] - mx
          const dy = y[(by + j) * w + bx + i] - my
          vx += dx * dx
          vy += dy * dy
          cov += dx * dy
        }
      vx /= n - 1
      vy /= n - 1
      cov /= n - 1
      total += ((2 * mx * my + C1) * (2 * cov + C2)) / ((mx * mx + my * my + C1) * (vx + vy + C2))
      count++
    }
  }
  return total / count
}

const result = {
  a: files[0],
  b: files[1],
  width: w,
  height: h,
  changedPixelRatio: +(changed / (w * h)).toFixed(5),
  meanAbsDiff: +(absSum / (w * h)).toFixed(3),
  ssim: +ssim(la, lb).toFixed(5),
}
if (diffIdx >= 0) writeFileSync(args[diffIdx + 1], PNG.sync.write(diff))
if (args.includes('--json')) console.log(JSON.stringify(result))
else
  console.log(
    'SSIM ' +
      result.ssim +
      '  changed ' +
      (result.changedPixelRatio * 100).toFixed(2) +
      '%  meanAbsDiff ' +
      result.meanAbsDiff,
  )
