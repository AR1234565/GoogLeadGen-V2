const fs = require('node:fs');
const csv = require('csv-parser');
const { canonicalLead } = require('./identity');
async function importCsv(file, { repository, dryRun = false, onRejected = async () => {} } = {}) {
  const result = { file, dryRun, accepted: 0, rejected: 0 };
  // Structural errors abort this file rather than guessing column positions.
  const input = fs.createReadStream(file);
  const parser = csv({ strict: true, mapHeaders: ({header}) => header.replace(/^\uFEFF/, '').trim() });
  input.on('error', error => parser.destroy(error));
  input.pipe(parser);
  let rowNumber = 1;
  try {
    for await (const row of parser) {
      rowNumber++;
      try { canonicalLead(row); }
      catch (error) {
        result.rejected++;
        await onRejected({ rowNumber, reason: error.message, row });
        continue;
      }
      if (!dryRun) await repository.saveLead(row, 'csv_import');
      result.accepted++;
    }
  } finally { input.destroy(); parser.destroy(); }
  return result;
}
module.exports = { importCsv };
