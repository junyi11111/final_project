// 보고서 Markdown → 인쇄용 HTML (그다음 브라우저에서 PDF로 인쇄)
// 사용법: node docs/build-report.mjs docs/report-beginner.md out.html
//  - {{INCLUDE 경로}}: 다른 문서를 끼워 넣고 제목 단계를 낮춘다
//  - {{INCLUDE_PATTERNS}}: docs/patterns/01~11 문서를 순서대로 끼워 넣는다
//  - ```mermaid 블록은 mermaid.js가 그림으로 그린다
import { readFileSync, writeFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { marked } from 'marked'

const [src, out] = process.argv.slice(2)
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..')

// 끼워 넣는 문서: 첫 제목(#)은 지정한 단계로, 나머지 제목은 그만큼 낮춘다
function demote(md, firstLevel) {
  let first = true
  return md.replace(/^(#{1,6}) (.*)$/gm, (_, hashes, text) => {
    if (first && hashes.length === 1) { first = false; return `${'#'.repeat(firstLevel)} ${text}` }
    return `${'#'.repeat(Math.min(6, hashes.length + firstLevel - 1))} ${text}`
  })
}
const read = (p) => readFileSync(path.join(root, p), 'utf8')

let md = readFileSync(src, 'utf8')
md = md.replace(/\{\{INCLUDE (.+?)\}\}/g, (_, p) => demote(read(p).replace(/^# .*\n/, '').replace(/^\s*두 과목 보고서.*\n/, ''), 2))
md = md.replace('{{INCLUDE_PATTERNS}}', () => readdirSync(path.join(root, 'docs/patterns'))
  .filter((f) => /^\d\d-/.test(f)).sort()
  .map((f) => `<div class="pattern">\n\n${demote(read(`docs/patterns/${f}`), 3)}\n\n</div>`).join('\n\n'))
md = md.replace('{{COMMIT}}', 'LMS 제출란에 기재')

const renderer = new marked.Renderer()
const baseCode = renderer.code.bind(renderer)
renderer.code = (token) => (token.lang === 'mermaid'
  ? `<pre class="mermaid">${token.text.replace(/</g, '&lt;')}</pre>`
  : baseCode(token))
const body = marked.parse(md, { renderer, gfm: true })

writeFileSync(out, `<!doctype html><html lang="ko"><head><meta charset="utf-8">
<title>Report</title>
<style>
  @page { size: A4; margin: 16mm 14mm; }
  body { font-family: 'Apple SD Gothic Neo', 'Noto Sans KR', sans-serif; font-size: 10.5pt; line-height: 1.6; color: #1d1d1d; }
  h1 { font-size: 20pt; border-bottom: 3px solid #1d1d1d; padding-bottom: 6px; }
  h2 { font-size: 15pt; border-bottom: 2px solid #1d1d1d; padding-bottom: 4px; margin-top: 28px; page-break-after: avoid; }
  h2:not(:first-of-type) { page-break-before: always; }
  h3 { font-size: 12.5pt; margin-top: 22px; page-break-after: avoid; }
  h4, h5 { font-size: 11pt; page-break-after: avoid; }
  .pattern { page-break-before: always; }
  table { border-collapse: collapse; width: 100%; margin: 8px 0; font-size: 9pt; page-break-inside: auto; }
  th, td { border: 1px solid #bbb; padding: 4px 6px; vertical-align: top; text-align: left; }
  th { background: #eee; }
  th, td { word-break: keep-all; overflow-wrap: anywhere; }
  td code { word-break: break-all; }
  tr { page-break-inside: avoid; }
  code { font-family: Menlo, monospace; font-size: 8.5pt; background: #f2f2f2; padding: 0 3px; }
  pre { background: #f6f6f6; border: 1px solid #ddd; padding: 8px; white-space: pre-wrap; word-break: break-all; font-size: 8.5pt; page-break-inside: avoid; }
  pre code { background: none; padding: 0; }
  pre.mermaid { background: #fff; border: 0; text-align: center; }
  blockquote { border-left: 4px solid #1d1d1d; margin: 8px 0; padding: 4px 12px; background: #f6f6f6; }
  hr { display: none; }
</style></head><body>
${body}
<script type="module">
  import mermaid from 'https://cdn.jsdelivr.net/npm/mermaid@11/dist/mermaid.esm.min.mjs'
  mermaid.initialize({ startOnLoad: false, theme: 'neutral', securityLevel: 'strict' })
  await mermaid.run({ querySelector: 'pre.mermaid' })
  document.body.dataset.ready = '1'
</script>
</body></html>`)
console.log('wrote', out)
