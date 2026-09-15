const {Bridge}=require('../src/storage/bridge');
const {config}=require('../config');
(async()=>{if(!config.postgres)throw new Error('Enable PostgreSQL first');const bridge=new Bridge();
try{const result=await bridge.replay();console.log(result);if(result.pending)process.exitCode=1;}finally{await bridge.close();}})()
.catch(()=>{console.error('Replay failed; check configuration and retained outbox.');process.exitCode=1;});
