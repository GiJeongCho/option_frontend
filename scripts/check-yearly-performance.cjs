const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { spawnSync } = require('node:child_process');
const ts = require('typescript');
const root = path.resolve(__dirname, '../..');
const moduleResult = { exports: {} };
const source = fs.readFileSync(path.join(root, 'frontend/src/strategyYearlyPerformance.ts'), 'utf8');
vm.runInNewContext(ts.transpileModule(source, { compilerOptions: {
  module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
} }).outputText, { exports: moduleResult.exports, module: moduleResult, Map });
const summarize = moduleResult.exports.summarizeStrategyYears;

const example = summarize([
  { date: '20240105', pnl: -25, tradeDay: true },
  { date: '20230803', pnl: 50, tradeDay: true },
  { date: '20230807', pnl: 0, tradeDay: true },
  { date: '20230810', pnl: 0, tradeDay: false },
], 100);
assert.equal(example[0].year, '2024');
assert.equal(example[0].returnPct, -25); // Same seed, not the previous year's ending balance.
assert.equal(example[1].returnPct, 50);
assert.equal(example[1].tradeDays, 2); // Breakeven fills count; no-trade dates do not.
assert.equal(example[1].breakEvenDays, 1);
assert.equal(example[1].winRatePct, 50);
assert.equal(example[1].start, '20230803');
assert.equal(example[1].end, '20230810');
assert.equal(summarize([{ date: '20260101', pnl: 100, tradeDay: true }], 0)[0].returnPct, null);
assert.equal(summarize([{ date: '20260101', pnl: 0, tradeDay: false }], 100)[0].winRatePct, null);
assert.equal(summarize([], 100).length, 0);

const fixture = spawnSync('python', ['-B', '-c', `
import json
from backend.app.strategy_analysis_service import StrategyAnalysisService
s=StrategyAnalysisService()
result=[]
for version,(_,daily_path,_) in s._trade_sources().items():
    if not daily_path.exists(): continue
    raw=s._read_csv(daily_path)
    if not raw: continue
    seed=int(raw[0]['start_cash'])
    daily=[{'date':r['date'],'pnl':int(r['pnl']),'tradeDay':s._version_row_has_trade(r)} for r in raw]
    expected={}
    if version.startswith(('S8-', 'S10-')):
        for year in sorted({r['date'][:4] for r in raw}):
            expected[year]=s.strategy_version_detail(version,year)['summary']
    result.append({'version':version,'seed':seed,'daily':daily,'expected':expected})
print(json.dumps(result))
`], { cwd: root, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
assert.equal(fixture.status, 0, fixture.stderr);
let yearChecks = 0;
for (const strategy of JSON.parse(fixture.stdout)) {
  const years = summarize(strategy.daily, strategy.seed);
  assert.equal(years.reduce((sum, year) => sum + year.pnl, 0), strategy.daily.reduce((sum, day) => sum + day.pnl, 0));
  assert.equal(years.reduce((sum, year) => sum + year.tradeDays, 0), strategy.daily.filter(day => day.tradeDay).length);
  for (const year of years) {
    const expected = strategy.expected[year.year];
    if (!expected) continue;
    assert.equal(year.pnl, expected.totalPnl);
    assert(Math.abs(year.returnPct - expected.totalReturnPct) < 1e-9);
    assert.equal(year.tradeDays, expected.tradeDays);
    assert.equal(year.wins, expected.profitableDays);
    assert.equal(year.losses, expected.losingDays);
    assert(Math.abs(year.winRatePct - expected.winRatePct) < 1e-9);
    yearChecks++;
  }
}
process.stdout.write(`Yearly summaries reconciled for ${JSON.parse(fixture.stdout).length} strategies; ${yearChecks} S8/S10 year filters matched.\n`);
