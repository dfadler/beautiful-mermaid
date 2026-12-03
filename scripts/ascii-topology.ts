/**
 * Scores how closely the ASCII grid's node placement and edge faces follow the
 * ELK layout, over the gallery flowchart/state/ER samples plus the fork-fixes
 * entries (#2645). The numbers gate each ASCII placement PR (Q3).
 *
 * `bend sides (real)` scores flowchart edges against real mermaid@12.3.0 (headless
 * Chromium; SKIPPED with a message when it cannot start). The other lines score
 * against our own ELK layout, which is not mermaid (#3234).
 *
 * Usage: tsx scripts/ascii-topology.ts [--verbose] [--misses (list face misses)] [--bend-misses (list bend-side misses, hint and real)] [--no-hints] [--dir TD|LR|RL|BT]
 */
import { allForkFixes } from '../demo/fork-fixes-data.ts'
import { samples } from '../samples/samples-data.ts'
import {
  addCounts,
  describeSample,
  emptyCounts,
  inScope,
  isExact,
  isFlowchart,
  isGraph,
  measureRealBends,
  measureSample,
  missLines,
  redirectDirection,
  scoreSubgraphLoops,
} from './lib/ascii-topology.ts'
import { startRealMermaid } from './lib/real-mermaid.ts'
import type { RealMermaidSession } from './lib/real-mermaid.ts'
import type { Counts } from './lib/ascii-topology.ts'

const list = [
  ...samples
    .filter((s) => isGraph(s.source))
    .map((s) => ({ title: s.title, source: redirectDirection(s.source) })),
  ...allForkFixes
    .filter((f) => inScope(f.id) && isGraph(f.source))
    .map((f) => ({
      title: `ENTRY ${f.id}`,
      source: redirectDirection(f.source),
    })),
]
const verbose = process.argv.includes('--verbose')
let total = emptyCounts()
let exact = 0
for (const e of list) {
  const c: Counts = measureSample(e.source, e.title)
  total = addCounts(total, c)
  if (isExact(c)) exact++
  if (verbose || !isExact(c)) console.log(describeSample(e.title, c, verbose))
}
const pct = (a: number, b: number): string =>
  `${a}/${b} (${b ? ((100 * a) / b).toFixed(1) : '-'}%)`
// `bend sides (real)`: flowcharts scored against real mermaid@12.3.0, which needs
// headless Chromium. Without it the line says so; it never reads as a pass.
let realLine: string
let realSession: RealMermaidSession | undefined
try {
  realSession = await startRealMermaid()
} catch (err) {
  realLine = `bend sides (real) SKIPPED: headless Chromium unavailable (${String(err).split('\n')[0]}); run \`pnpm exec playwright install chromium\``
}
if (realSession) {
  let ok = 0
  let n = 0
  let unscored = 0
  let failed = 0
  const flow = list.filter((e) => isFlowchart(e.source))
  for (const [k, e] of flow.entries()) {
    const misses: string[] = []
    try {
      const c = await measureRealBends(e.source, realSession, `rb${k}`, misses)
      ok += c.realBendOk
      n += c.realBends
      unscored += c.unscored
    } catch (err) {
      failed++
      console.error(
        `bend sides (real): ${e.title}: ${String(err).slice(0, 100)}`,
      )
    }
    if (process.argv.includes('--bend-misses'))
      missLines(`${e.title} (real)`, misses, true).forEach((l) =>
        console.log(l),
      )
  }
  await realSession.close()
  realLine =
    `bend sides (real, mermaid@12.3.0, flowcharts, self-loops excluded) ${pct(ok, n)}` +
    (unscored || failed
      ? ` [UNSCORED: ${unscored} edges without a real route, ${failed} samples failed to render]`
      : '')
}
const loops = scoreSubgraphLoops(verbose)
loops.lines.forEach((l) => console.log(l))
console.log(
  `samples ${list.length}, exact ${exact}\n` +
    `layer pairs ${pct(total.layerOk, total.layerPairs)}\n` +
    `in-layer order pairs ${pct(total.orderOk, total.orderPairs)}\n` +
    `alignment pairs within ${0.5} node widths ${pct(total.alignOk, total.layerPairs)}, mean deviation ${(total.alignDev / total.layerPairs).toFixed(2)}\n` +
    `edge-end faces ${pct(total.faceOk, total.faceEnds)}\n` +
    `self-loop hooks ${pct(total.loopHooks, total.loops)}\n` +
    `end cells ${pct(total.endCells, total.endCellsWant)}\n` +
    `arrowheads ${pct(total.arrows, total.arrowsWant)}\n` +
    `bend sides (vs our own ELK hint, not mermaid) ${pct(total.bendOk, total.bends)}\n` +
    `${realLine!}\n` +
    `subgraph self-loop cases exact ${pct(loops.exact, loops.cases)}, hooks ${pct(loops.counts.loopHooks, loops.counts.loops)}, faces ${pct(loops.counts.faceOk, loops.counts.faceEnds)}`,
)
