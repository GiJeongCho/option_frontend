const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const readline = require('node:readline');
const assert = require('node:assert/strict');
const ts = require('typescript');
const root = path.resolve(__dirname, '..');
let fixture;
function load(file, extra = '') {
  const source = fs.readFileSync(path.join(root, file), 'utf8') + extra;
  const output = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX,
  } }).outputText;
  const module = { exports: {} };
  vm.runInNewContext(output, { module, exports: module.exports, require: (id) => {
    if (id.endsWith('/optionIndicators')) return indicators;
    if (id.endsWith('/strategyTradeAnnotations')) return annotations;
    if (id === '../api') return {
      fetchBars: async (date) => ({ bars: date === fixture.date ? fixture.bars : fixture.seriesBars }),
      fetchOptionSeriesBars: async () => ({ bars: fixture.seriesBars }),
    };
    return {};
  }, AbortController, Map, Set, Date, Number, Math, Promise });
  return module.exports;
}
const indicators = load('src/optionIndicators.ts');
const annotations = load('src/strategyTradeAnnotations.ts');
const inspector = load('src/components/StrategyTradeInspector.tsx',
  '\nexport const auditExports = { loadP0ExportContexts, buildTradesCsv };').auditExports;

function parseCsv(text) {
  const rows = []; let row = [], value = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"') {
      if (quoted && text[i + 1] === '"') { value += '"'; i++; } else quoted = !quoted;
    } else if (ch === ',' && !quoted) { row.push(value); value = ''; }
    else if ((ch === '\r' || ch === '\n') && !quoted) {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(value); rows.push(row); row = []; value = '';
    } else value += ch;
  }
  row.push(value); rows.push(row); return rows;
}
const pad = (minute) => `${String(Math.floor(minute / 100)).padStart(2, '0')}:${String(minute % 100).padStart(2, '0')}`;

async function main() {
  const stats = { cases: 0, records: 0, fills: 0, buyFills: 0, ma120BuyFills: 0, ma120Signals: 0,
    csvRows: 0, oppositeSignals: 0, errors: [] };
  const input = readline.createInterface({ input: fs.createReadStream(process.argv[2]), crlfDelay: Infinity });
  for await (const line of input) {
    fixture = JSON.parse(line);
    try {
      const records = Object.values(fixture.records);
      const base = records[0];
      const signal = base.pairSignal;
      const opposite = annotations.actualTradeBar(fixture.oppositeBars, fixture.date, signal.minute);
      assert(opposite && opposite.close <= signal.p0 * .5 + 1e-9, 'opposite half signal');
      assert(Math.abs(opposite.close - signal.close) < 1e-9, 'opposite close');
      stats.oppositeSignals++;
      const contexts = await inspector.loadP0ExportContexts([base], new AbortController().signal, () => {});
      for (const [version, record] of Object.entries(fixture.records)) {
        const details = annotations.buildTradeMarkerDetails(record, fixture.bars);
        const fills = record.trades.filter((trade) => trade.side === 'BUY' || trade.side === 'SELL');
        assert.equal(details.length, fills.length, 'missing fill marker');
        const csv = parseCsv(inspector.buildTradesCsv([record], version, contexts, fixture.sources[version]));
        const csvWidth = /^S1-v0\.[23456]$/.test(version) ? 55 : 40;
        assert.equal(csv[0].length, csvWidth, 'CSV header width');
        assert.equal(csv.length - 1, record.trades.length, 'CSV fill count');
        for (let i = 0; i < fills.length; i++) {
          const trade = fills[i]; const marker = details[i].marker; const row = csv[i + 1];
          assert.equal(row.length, csvWidth, 'CSV row width');
          if (/^S1-v0\.[23456]$/.test(version)) {
            assert.equal(Number(row[44]), trade.executionContext.sourceBuyRow, 'source buy row');
            assert.equal(Number(row[46]), trade.executionContext.sourceSellRow, 'source sell row');
            assert.equal(Number(row[48]), trade.executionContext.budgetBefore, 'budget before');
            assert.equal(Number(row[49]), trade.executionContext.budgetAfter, 'budget after');
          }
          assert.equal(row[6], pad(trade.minute), 'CSV fill minute');
          assert.equal(Number(row[7]), trade.price, 'CSV fill price');
          assert.equal(Number(row[8]), trade.quantity, 'CSV fill quantity');
          assert.equal(row[31], marker.text, 'CSV/chart marker label');
          assert.equal(row[33], fixture.sources[version].dataRevision, 'CSV revision');
          assert.equal(row[34], trade.executionId, 'paired execution ID');
          assert.equal(row[35], pad(trade.entryMinute), 'paired entry minute');
          assert.equal(Number(row[37]), trade.entryCashCost, 'entry cost with fee');
          if (trade.stopPolicy) {
            assert.equal(row[23], trade.stopPrice == null ? '' : String(trade.stopPrice), 'actual conditional stop in CSV');
            assert(row[24].includes('신규매수 제외선'), 'half P0 is not the conditional stop');
            if (trade.stopPolicy === 'NO_PRICE_STOP') assert(row[13].includes('가격 손절 없음'), 'no-stop explanation');
            else assert(row[13].includes('P0×9.91%'), 'conditional stop explanation');
            if (trade.side === 'BUY') {
              const raw = annotations.actualTradeBar(fixture.bars, fixture.date, trade.minute);
              assert(trade.price <= raw.high + 1e-9, 'fill exceeds actual candle high');
              assert(trade.quantity <= Math.floor(raw.volume / 10), 'fill exceeds volume capacity');
            }
          }
          if (trade.side === 'BUY') assert.equal(row[38], '', 'no realized PnL on BUY');
          else {
            assert.equal(Number(row[38]), trade.realizedPnl, 'realized net PnL');
            assert(Math.abs(Number(row[39]) - trade.realizedReturnPct) < 1e-6, 'realized return');
          }
          assert(!row[12].startsWith('PAIR_ENTRY_'), 'untranslated reason');
          const expected = Date.parse(`${fixture.date.slice(0, 4)}-${fixture.date.slice(4, 6)}-${fixture.date.slice(6, 8)}T${pad(trade.minute)}:00+09:00`) / 1000;
          assert.equal(marker.time, expected, 'marker date/minute');
          if (trade.side === 'BUY') {
            stats.buyFills++;
            assert(!trade.reason.includes('MA5'), 'outdated S8 MA5 result');
            if (trade.reason === 'PAIR_ENTRY_MA120_CROSS') {
              assert(marker.text.startsWith('B1 120 '), 'MA120 fill label');
              assert.equal(row[27], pad(signal.ma120CrossMinute), 'CSV cross minute');
              assert.equal(Number(row[28]), signal.ma120CrossClose, 'CSV cross close');
              assert.equal(Number(row[29]), signal.ma120CrossValue, 'CSV MA120 value');
              assert.equal(row[30], pad(signal.orderReadyMinute), 'CSV order ready');
              assert(trade.minute > signal.ma120CrossMinute, 'fill precedes completed signal');
              stats.ma120BuyFills++;
            }
          }
          stats.fills++; stats.csvRows++;
        }
        if (fills.some((trade) => trade.reason === 'PAIR_ENTRY_MA120_CROSS')) {
          const marker = annotations.buildMA120SignalMarker(record, fixture.bars);
          assert(marker && marker.shape === 'circle', 'missing MA120 signal marker');
          assert.equal(marker.time, annotations.actualTradeBar(fixture.bars, fixture.date, signal.ma120CrossMinute).time);
          stats.ma120Signals++;
        }
        stats.records++;
      }
      stats.cases++;
    } catch (error) { stats.errors.push({ date: fixture.date, code: fixture.code, error: error.message }); }
    if ((stats.cases + stats.errors.length) % 100 === 0) process.stdout.write(`checked ${stats.cases + stats.errors.length}\n`);
  }
  stats.dataRevisions = Object.fromEntries(Object.entries(fixture.sources).map(([version, source]) => [version, source.dataRevision]));
  fs.writeFileSync(process.argv[3], JSON.stringify(stats, null, 2));
  process.stdout.write(JSON.stringify(stats) + '\n');
  if (stats.errors.length) process.exitCode = 1;
}
main().catch((error) => { process.stderr.write(error.stack + '\n'); process.exitCode = 1; });
