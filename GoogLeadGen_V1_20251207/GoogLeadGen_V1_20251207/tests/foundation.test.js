const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const {PGlite}=require('@electric-sql/pglite');
const {migrate}=require('../src/storage/database');
const {Repository}=require('../src/storage/repository');
const {Bridge}=require('../src/storage/bridge');
const {domainOf,canonicalLead}=require('../src/storage/identity');
const {runPipeline}=require('../pipeline');
const {processLeads,parsePhone}=require('../enrich');
const {getEmailCategory}=require('../src/emailValidator');
const EmailScraper=require('../src/emailScraper');
const lead={name:'Acme Furniture',website:'https://www.acme.co.uk/shop',address:'1 Main Street',city:'London',country:'United Kingdom',mapLink:'https://maps.example/acme',businessType:'custom furniture',phone:'+442079460123'};
async function database(t) {const db=new PGlite();await migrate(db);t.after(()=>db.close());return db;}
test('domain identity handles subdomains, country suffixes and private hosting',()=>{
 assert.equal(domainOf('https://shop.acme.co.uk/products'),'acme.co.uk');
 assert.equal(domainOf('https://alice.github.io'),'alice.github.io');
 assert.equal(domainOf('https://bob.github.io'),'bob.github.io');
 assert.equal(domainOf('javascript:alert(1)'),null);
 assert.equal(domainOf('http://127.0.0.1'),null);
 assert.throws(()=>canonicalLead({name:'Common Name'}),/INSUFFICIENT/);
});
test('migrations rerun, duplicate discoveries retain locations, generic emails stay unverified',async t=>{
 const db=await database(t);await migrate(db);const repo=new Repository(db);
 const id=await repo.saveLead(lead);assert.equal(await repo.saveLead(lead),id);
 assert.equal(await repo.saveLead({...lead,address:'2 Main Street',mapLink:'https://maps.example/second'}),id);
 await repo.saveLead({...lead,'All Email Addresses':'info@acme.co.uk; sales@acme.co.uk'});
 assert.equal((await db.query('SELECT * FROM companies')).rows.length,1);
 assert.equal((await db.query('SELECT * FROM company_locations')).rows.length,2);
 const emails=(await db.query("SELECT * FROM contact_channels WHERE type='EMAIL'")).rows;
 assert.equal(emails.length,2);assert(emails.every(e=>e.verification_status==='UNVERIFIED'));
 assert.deepEqual(emails.map(e=>e.classification).sort(),['DEPARTMENT','GENERIC']);
});
test('no-domain record upgrades without losing location or company identity',async t=>{
 const db=await database(t);const repo=new Repository(db);
 const id=await repo.saveLead({...lead,website:''});
 assert.equal(await repo.saveLead(lead),id);
 assert.equal(await repo.saveLead({...lead,website:''}),id);
 assert.equal((await db.query('SELECT * FROM companies')).rows.length,1);
});
test('jobs recover expired leases and reject stale completion',async t=>{
 const db=await database(t);const repo=new Repository(db);const id=await repo.saveLead(lead);
 await repo.enqueue(id,'CRAWL');await repo.enqueue(id,'CRAWL');
 const first=await repo.claim('CRAWL','worker-a');assert(first);
 assert.equal(await repo.claim('CRAWL','worker-b'),null);
 await db.query("UPDATE pipeline_jobs SET locked_at=now()-interval '1 hour' WHERE id=$1",[first.id]);
 const second=await repo.claim('CRAWL','worker-b');assert.equal(second.attempt_count,2);
 await assert.rejects(repo.finish(first.id,'worker-a',first.attempt_count,{}),/LEASE_LOST/);
 await repo.fail(second.id,'worker-b',second.attempt_count,'FETCH_FAILED',2);
 assert.equal((await db.query('SELECT status FROM pipeline_jobs WHERE id=$1',[first.id])).rows[0].status,'MANUAL_REVIEW');
});
test('outbox survives database outage and replays idempotently after restart',async t=>{
 const db=await database(t);const dir=await fs.mkdtemp(path.join(os.tmpdir(),'googleadgen-outbox-'));t.after(()=>fs.rm(dir,{recursive:true,force:true}));
 const offline=new Bridge({enabled:true,db:{query:async()=>{throw Error('offline');}},stateDir:dir});
 const event={kind:'lead',row:lead,provider:'google_maps'};
 await offline.send(event);await offline.send(event);
 assert.equal((await fs.readdir(path.join(dir,'outbox'))).filter(f=>f.endsWith('.json')).length,1);
 const online=new Bridge({enabled:true,db,stateDir:dir});
 assert.deepEqual(await online.replay(),{applied:1,pending:0});
 await online.send(event);assert.equal((await db.query('SELECT * FROM companies')).rows.length,1);
 await online.send({kind:'complete',campaign:'test',keyword:'furniture',outputDir:'/tmp/example'});
 assert((await online.completed('test')).has('furniture'));assert.equal((await online.completed('other')).size,0);
});
test('email cache survives restart and does not treat failed visits as success',async t=>{
 const db=await database(t);const dir=await fs.mkdtemp(path.join(os.tmpdir(),'googleadgen-cache-'));t.after(()=>fs.rm(dir,{recursive:true,force:true}));
 const row={'Business Name':lead.name,Website:lead.website,'Map Link':lead.mapLink};
 let calls=0;const scraper={visitAndExtract:async()=>{calls++;return ['info@acme.co.uk'];}};
 await new Bridge({enabled:true,db,stateDir:dir}).emails(row,scraper);
 assert.deepEqual(await new Bridge({enabled:true,db,stateDir:dir}).emails(row,scraper),['info@acme.co.uk']);assert.equal(calls,1);
 const failed={lastError:'FETCH_FAILED',visitAndExtract:async()=>[]};
 const b=new Bridge({enabled:true,db,stateDir:dir});await b.emails({...row,Website:'https://failed.example.com'},failed);
 assert.equal(await b.repository().cache('example.com',168),null);
});
test('email extraction preserves plus tags and long suffixes; malformed addresses fail',async()=>{
 const scraper=new EmailScraper();
 const text='john+sales@acme.com john@acme.technology';
 const emails=await scraper.extractEmailsFromPage({content:async()=>text,evaluate:async()=>text});
 assert.deepEqual(emails,['john+sales@acme.com','john@acme.technology']);
 assert.equal(getEmailCategory('not-an-email'),'INVALID');assert.equal(getEmailCategory('info@acme.com'),'INVALID');
 assert.equal(parsePhone('+14155552671').isMobile,false);
});
test('legacy pipeline writes all four exclusive CSV categories with PostgreSQL disabled',async t=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'googleadgen-regression-'));t.after(()=>fs.rm(dir,{recursive:true,force:true}));
 const bridge=new Bridge({enabled:false,stateDir:dir});
 const rows=['valid','generic','empty','missing'].map((name,i)=>({...lead,name,website:i===3?'':`https://${name}.example.com`,mapLink:`https://maps.example/${name}`}));
 const maps={launch:async()=>{},search:async()=>{},scrollResults:async()=>{},close:async()=>{},extractBusinessDetails:async(limit,cb)=>{for(const row of rows)await cb(row);return rows;}};
 const email={launch:async()=>{},close:async()=>{},visitAndExtract:async url=>url.includes('valid.')?['john@example.com']:url.includes('generic.')?['info@example.com']:[]};
 // Use a non-placeholder domain so the existing export policy accepts the personal email.
 email.visitAndExtract=async url=>url.includes('valid.')?['john@acme.co.uk']:url.includes('generic.')?['info@acme.co.uk']:[];
 const result=await runPipeline('furniture',4,{parentDir:dir,scraper:maps,bridge,enrich:(input,output)=>processLeads(input,output,{bridge,scraper:email})});
 for(const file of ['leads.csv','emails_found.csv','invalid_emails.csv','emails_not_found.csv','no_website.csv'])assert((await fs.readFile(path.join(result.outputDir,file),'utf8')).length>0);
 for(const file of ['emails_found.csv','invalid_emails.csv','emails_not_found.csv','no_website.csv'])assert.equal((await fs.readFile(path.join(result.outputDir,file),'utf8')).trim().split('\n').length,2);
 await assert.rejects(fs.access(path.join(dir,'outbox')));
});

test('CSV import is repeatable and preserves quoted multiline fields',async t=>{
 const {importCsv}=require('../src/storage/importer');const {mergeFiles}=require('../src/csvMerge');
 const db=await database(t);const repo=new Repository(db);
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'googleadgen-import-'));t.after(()=>fs.rm(dir,{recursive:true,force:true}));
 const file=path.join(dir,'leads.csv');
 await fs.writeFile(file,'Business Name,Website,Address,City,Country\n"Acme, Ltd",https://acme.co.uk,"First floor\n1 Main St",London,UK\n');
 await importCsv(file,{repository:repo});await importCsv(file,{repository:repo});
 assert.equal((await db.query('SELECT * FROM companies')).rows.length,1);
 const merged=path.join(dir,'merged.csv');assert.equal(await mergeFiles([file,file],merged),2);
 assert.equal((await importCsv(merged,{dryRun:true})).accepted,2);
 const bad=path.join(dir,'bad.csv');await fs.writeFile(bad,'Business Name,Website\nAcme,https://acme.co.uk,extra\n');
 await assert.rejects(importCsv(bad,{dryRun:true}),/Row length/);
 const mismatch=path.join(dir,'mismatch.csv');await fs.writeFile(mismatch,'Company Name,Website\nAcme,https://acme.co.uk\n');
 const before=await fs.readFile(merged,'utf8');await assert.rejects(mergeFiles([file,mismatch],merged),/HEADER_MISMATCH/);
 assert.equal(await fs.readFile(merged,'utf8'),before);
});
test('batch uses database completion and records progress only after success',async t=>{
 const {runBatch}=require('../batch_runner');const dir=await fs.mkdtemp(path.join(os.tmpdir(),'googleadgen-batch-'));t.after(()=>fs.rm(dir,{recursive:true,force:true}));
 await fs.writeFile(path.join(dir,'keywords.txt'),'done\npending\n');
 const sent=[];const bridge={replay:async()=>{},completed:async()=>new Set(['done']),send:async e=>sent.push(e)};
 let launches=0;await runBatch(5,{root:dir,bridge,retryMs:1,launch:async()=>{if(++launches===1)throw Error('temporary');},merge:async()=>{}});
 assert.equal(launches,2);assert.equal(sent.length,1);assert.equal(sent[0].keyword,'pending');
 assert.equal((await fs.readFile(path.join(dir,'progress.log'),'utf8')).trim(),'pending');
 await fs.writeFile(path.join(dir,'keywords.txt'),'failure\n');let failures=0;
 await assert.rejects(runBatch(5,{root:dir,bridge,retryMs:1,launch:async()=>{failures++;throw Error('permanent');},merge:async()=>{}}),/Retry limit/);
 assert.equal(failures,3);assert.equal(sent.length,1);
});
test('invalid identities are retained separately and never poison the replay queue',async t=>{
 const db=await database(t);const dir=await fs.mkdtemp(path.join(os.tmpdir(),'googleadgen-rejected-'));t.after(()=>fs.rm(dir,{recursive:true,force:true}));
 const bridge=new Bridge({enabled:true,db,stateDir:dir});
 await bridge.send({kind:'lead',row:{name:'Missing identity'}});
 await bridge.send({kind:'lead',row:lead});
 assert.equal((await fs.readdir(path.join(dir,'rejected'))).length,1);
 assert.equal((await db.query('SELECT * FROM companies')).rows.length,1);
 assert.equal((await bridge.replay()).pending,0);
});
test('delayed scan replay never refreshes or overwrites newer cache results',async t=>{
 const db=await database(t);const repo=new Repository(db);
 await repo.saveScan(lead,['new@acme.co.uk'],new Date().toISOString());
 await repo.saveScan(lead,['old@acme.co.uk'],'2000-01-01T00:00:00Z');
 assert.deepEqual((await repo.cache('acme.co.uk',168)).emails,['new@acme.co.uk']);
});

test('resolving a no-website location into an existing domain merges its history',async t=>{
 const db=await database(t);const repo=new Repository(db);
 const first=await repo.saveLead(lead);
 const second={...lead,name:'Acme North',address:'9 North Street',mapLink:'https://maps.example/north',website:''};
 await repo.saveLead({...second,'All Email Addresses':'info@acme.co.uk'});
 assert.equal((await db.query('SELECT * FROM companies')).rows.length,2);
 assert.equal(await repo.saveLead({...second,website:lead.website}),first);
 assert.equal((await db.query('SELECT * FROM companies')).rows.length,1);
 assert.equal((await db.query('SELECT * FROM company_locations')).rows.length,2);
 assert.equal((await db.query("SELECT * FROM contact_channels WHERE type='EMAIL'")).rows.length,1);
});
test('failed extraction preserves already-streamed CSV discoveries',async t=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'googleadgen-crash-'));t.after(()=>fs.rm(dir,{recursive:true,force:true}));
 let closed=false;const maps={launch:async()=>{},search:async()=>{},scrollResults:async()=>{},close:async()=>{closed=true;},extractBusinessDetails:async(n,cb)=>{await cb(lead);throw Error('browser failure');}};
 await assert.rejects(runPipeline('sample',5,{parentDir:dir,scraper:maps,bridge:new Bridge({enabled:false})}),/browser failure/);
 const [folder]=await fs.readdir(dir);assert((await fs.readFile(path.join(dir,folder,'leads.csv'),'utf8')).includes('Acme Furniture'));assert(closed);
});
