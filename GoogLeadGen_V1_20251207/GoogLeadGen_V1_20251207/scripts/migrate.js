const {connect,migrate}=require('../src/storage/database');
(async()=>{const db=connect();try{await migrate(db);console.log('Migrations applied successfully');}finally{await db.end();}})()
.catch(()=>{console.error('Migration failed. Check database access and server logs; credentials are not printed.');process.exitCode=1;});
