const fs = require('node:fs');
const path = require('node:path');
const readline = require('node:readline/promises');
const GoogleMapsScraper = require('./src/scraper');
const { initCsvWriter } = require('./src/csvHelper');
const { processLeads } = require('./enrich');
const { log } = require('./src/utils');
const { Bridge } = require('./src/storage/bridge');
function sanitizeFilename(name) { return name.replace(/[^a-z0-9]/gi, '_').toLowerCase(); }
async function runPipeline(keyword, limit = 100, options = {}) {
  if (!keyword?.trim() || !Number.isSafeInteger(limit) || limit < 1) throw new Error('Keyword and positive integer limit required');
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const parent = options.parentDir || process.env.BATCH_OUTPUT_DIR || path.join(process.cwd(), 'batch_result', `${sanitizeFilename(keyword.split(/\s+/)[0])}_${timestamp}_result`);
  const outputDir = path.join(parent, `results_${timestamp}_${sanitizeFilename(keyword)}`);
  fs.mkdirSync(outputDir, { recursive: true });
  const signal = options.signal;
  const leadsFile = path.join(outputDir, 'leads.csv');
  const writer = initCsvWriter(leadsFile);
  const scraper = options.scraper || new GoogleMapsScraper();
  const bridge = options.bridge || new Bridge();
  try {
    signal?.throwIfAborted();
    await bridge.replay();
    await scraper.launch();
    await scraper.search(keyword);
    await scraper.scrollResults(limit);
    const leads = await scraper.extractBusinessDetails(limit, async lead => {
      signal?.throwIfAborted();
      await writer.writeRecords([lead]); // Preserve CSV before optional persistence.
      await bridge.send({ kind: 'lead', row: lead, provider: 'google_maps' });
    }, keyword);
    await scraper.close();
    if (leads.length) await (options.enrich || processLeads)(leadsFile, outputDir, { bridge, signal });
    signal?.throwIfAborted();
    log('Pipeline complete', { keyword, discoveries: leads.length, outputDir });
    return { outputDir, count: leads.length };
  } finally {
    await scraper.close().catch(() => {});
    if (!options.bridge) await bridge.close();
  }
}
async function main() {
  let [keyword, value] = process.argv.slice(2);
  if (!keyword) {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    try {
      keyword = await rl.question('Enter search keyword: ');
      value = await rl.question('Enter max results (default 100): ');
    } finally { rl.close(); }
  }
  const controller = new AbortController();
  const stop = () => controller.abort();
  process.once('SIGINT', stop); process.once('SIGTERM', stop);
  try { await runPipeline(keyword, value ? Number(value) : 100, { signal: controller.signal }); }
  finally { process.removeListener('SIGINT', stop); process.removeListener('SIGTERM', stop); }
}
if (require.main === module) main().catch(error => { log(error.message, {stage:'pipeline'}, 'error'); process.exitCode = 1; });
module.exports = { runPipeline };
