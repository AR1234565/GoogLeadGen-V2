const fs=require('node:fs/promises');
const path=require('node:path');
const {spawn}=require('node:child_process');
const readline=require('node:readline/promises');
const {config}=require('./config');
const {Bridge}=require('./src/storage/bridge');
const {hash}=require('./src/storage/identity');
const {mergeBatch}=require('./src/csvMerge');
const {log}=require('./src/logger');
const {setTimeout:delay}=require('node:timers/promises');
function progressFile(campaign,root=process.cwd()){
  return campaign==='legacy'?path.join(root,'progress.log'):path.join(config.stateDir,`progress-${hash(campaign)}.log`);
}
async function readProgress(file){try{return new Set((await fs.readFile(file,'utf8')).split(/\r?\n/).map(s=>s.trim()).filter(Boolean));}catch(e){if(e.code==='ENOENT')return new Set();throw e;}}
async function appendProgress(file,keyword){
  await fs.mkdir(path.dirname(file),{recursive:true});const handle=await fs.open(file,'a',0o600);
  try{await handle.writeFile(keyword+'\n');await handle.sync();}finally{await handle.close();}
}
function launchPipeline(keyword,limit,outputDir,signal){
  return new Promise((resolve,reject)=>{
    const child=spawn(process.execPath,[path.join(__dirname,'pipeline.js'),keyword,String(limit)],{
      stdio:'inherit',env:{...process.env,BATCH_OUTPUT_DIR:outputDir},signal,
    });
    child.once('error',reject);
    child.once('close',code=>code===0?resolve():reject(new Error('PIPELINE_FAILED')));
  });
}
async function runBatch(limit=100,options={}){
  if(!Number.isSafeInteger(limit)||limit<1)throw new Error('Positive integer limit required');
  const root=options.root||process.cwd();const campaign=options.campaign||config.campaign;
  const bridge=options.bridge||new Bridge();const signal=options.signal;
  const progress=options.progressFile||progressFile(campaign,root);
  try{
    const keywords=[...new Set((await fs.readFile(path.join(root,'keywords.txt'),'utf8')).split(/\r?\n/).map(s=>s.trim()).filter(s=>s&&!s.startsWith('#')))];
    await bridge.replay();const done=await readProgress(progress);
    for(const keyword of await bridge.completed(campaign))done.add(keyword);
    const pending=keywords.filter(k=>!done.has(k));
    log('Batch resume loaded',{campaign_id:campaign,keywords:keywords.length,pending:pending.length});
    if(!pending.length)return;
    const outputDir=path.join(root,'batch_result',`batch_${new Date().toISOString().replace(/[:.]/g,'-')}`);
    await fs.mkdir(outputDir,{recursive:true});
    for(const keyword of pending){
      let success=false;
      for(let attempt=1;attempt<=config.batchMaxAttempts;attempt++){
        signal?.throwIfAborted();
        try{
          await (options.launch||launchPipeline)(keyword,limit,outputDir,signal);
          signal?.throwIfAborted();
          await bridge.send({kind:'complete',campaign,keyword,outputDir});
          await appendProgress(progress,keyword);success=true;break;
        }catch(e){
          signal?.throwIfAborted();
          log('Keyword attempt failed',{campaign_id:campaign,keyword,attempt_count:attempt},'warn');
          if(attempt<config.batchMaxAttempts)await delay(options.retryMs??config.retryMs,undefined,{signal});
        }
      }
      if(!success)throw new Error('Retry limit reached; keyword remains pending');
    }
    await (options.merge||mergeBatch)(outputDir);
    log('Batch complete',{campaign_id:campaign,outputDir});
  }finally{if(!options.bridge)await bridge.close();}
}
async function main(){
  let value=process.argv[2];
  if(value===undefined){const rl=readline.createInterface({input:process.stdin,output:process.stdout});
    try{value=await rl.question('Enter max results per keyword (default 100): ');}finally{rl.close();}}
  const controller=new AbortController();const stop=()=>controller.abort();
  process.once('SIGINT',stop);process.once('SIGTERM',stop);
  try{await runBatch(value?Number(value):100,{signal:controller.signal});}
  finally{process.removeListener('SIGINT',stop);process.removeListener('SIGTERM',stop);}
}
if(require.main===module)main().catch(error=>{log(error.message,{stage:'batch'},'error');process.exitCode=1;});
module.exports={runBatch,progressFile};
