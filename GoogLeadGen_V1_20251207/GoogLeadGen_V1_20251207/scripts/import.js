const fs = require('node:fs/promises');
const path = require('node:path');
const {config} = require('../config');
const {connect} = require('../src/storage/database');
const {Repository} = require('../src/storage/repository');
const {importCsv} = require('../src/storage/importer');
const {hash} = require('../src/storage/identity');
async function main() {
  const args=process.argv.slice(2); const dryRun=args.includes('--dry-run');
  const files=args.filter(a=>a!=='--dry-run');
  if(!files.length) throw new Error('Usage: npm run db:import -- [--dry-run] FILE.csv [FILE.csv ...]');
  let db;
  try {
    if(!dryRun) db=connect();
    for(const file of files) {
      const dir=path.join(config.stateDir,'import-rejections');
      const onRejected=async record=>{
        if(dryRun)return;
        await fs.mkdir(dir,{recursive:true,mode:0o700});
        await fs.appendFile(path.join(dir,hash(path.resolve(file))+'.jsonl'),JSON.stringify(record)+'\n',{mode:0o600});
      };
      const result=await importCsv(file,{dryRun,repository:db?new Repository(db):null,onRejected});
      console.log(JSON.stringify(result));
      if(result.rejected) process.exitCode=2;
    }
  } finally {if(db)await db.end();}
}
main().catch(error=>{console.error('Import stopped:',require('../src/logger').redact(error.message));process.exitCode=1;});
