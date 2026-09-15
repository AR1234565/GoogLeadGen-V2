const fs = require('node:fs/promises');
const path = require('node:path');
const { config } = require('../../config');
const { log } = require('../logger');
const { hash, domainOf, canonicalLead } = require('./identity');
const { Repository } = require('./repository');
const { connect } = require('./database');
class Bridge {
  constructor({ enabled = config.postgres, db, stateDir = config.stateDir } = {}) {
    this.enabled = enabled; this.stateDir = stateDir; this.db = db;
    this.repo = db ? new Repository(db) : null; this.retryAt = 0;
  }
  repository() {
    if (!this.repo) { this.db = connect(); this.repo = new Repository(this.db); }
    return this.repo;
  }
  async apply(event) {
    const repo = this.repository();
    if (event.kind === 'lead') return repo.saveLead(event.row, event.provider);
    if (event.kind === 'scan') return repo.saveScan(event.row, event.emails, event.observedAt);
    if (event.kind === 'complete') return repo.completeKeyword(event.campaign,event.keyword,event.outputDir);
    throw new Error('UNKNOWN_OUTBOX_EVENT');
  }
  async send(event) {
    if (!this.enabled) return;
    if (event.kind === 'lead' || event.kind === 'scan') {
      try { canonicalLead(event.row); } catch (error) {
        const rejected = path.join(this.stateDir, 'rejected');
        await fs.mkdir(rejected, {recursive:true,mode:0o700});
        await fs.writeFile(path.join(rejected,hash(JSON.stringify(event))+'.json'),JSON.stringify({event,reason:error.message}),{mode:0o600});
        log('Record retained for manual review', {reason:error.message}, 'warn');
        return;
      }
    }
    if (event.kind === 'scan' && !event.observedAt) event = {...event,observedAt:new Date().toISOString()};
    // Write-ahead outbox: durable before attempting PostgreSQL; safe replay after process death.
    const dir = path.join(this.stateDir,'outbox');
    await fs.mkdir(dir,{recursive:true,mode:0o700});
    const body=JSON.stringify(event);
    const file=path.join(dir,hash(body)+'.json');
    const tmp=file+`.${process.pid}.tmp`;
    const handle=await fs.open(tmp,'w',0o600);
    try { await handle.writeFile(body); await handle.sync(); } finally { await handle.close(); }
    await fs.rename(tmp,file);
    if (Date.now()<this.retryAt) return;
    try { await this.apply(event); await fs.unlink(file); }
    catch { this.retryAt=Date.now()+30000; log('Database write deferred; CSV and outbox retained',{stage:event.kind},'warn'); }
  }
  async replay() {
    if (!this.enabled) return { pending:0 };
    const dir=path.join(this.stateDir,'outbox');
    const files=(await fs.readdir(dir).catch(e=>{if(e.code==='ENOENT')return [];throw e;})).filter(f=>f.endsWith('.json'));
    // Completion checkpoints come last, after the discoveries/contacts they describe.
    const events=await Promise.all(files.map(async file=>({file,event:JSON.parse(await fs.readFile(path.join(dir,file),'utf8'))})));
    events.sort((a,b)=>(a.event.kind==='complete')-(b.event.kind==='complete'));
    let applied=0;
    for (const {file,event} of events) {
      try { await this.apply(event); await fs.unlink(path.join(dir,file)); applied++; }
      catch { this.retryAt=Date.now()+30000; log('Outbox replay paused; database or record requires attention',{},'warn'); break; }
    }
    return {applied,pending:events.length-applied};
  }
  async completed(campaign) {
    if (!this.enabled) return new Set();
    try { return await this.repository().completed(campaign); }
    catch { log('Database resume unavailable; using local progress',{},'warn'); return new Set(); }
  }
  async emails(row, scraper) {
    const domain=domainOf(row.Website);
    if (this.enabled && domain && Date.now()>=this.retryAt) {
      try { const cached=await this.repository().cache(domain,config.cacheHours); if(cached) return cached.emails; }
      catch { this.retryAt=Date.now()+30000; }
    }
    const emails=await scraper.visitAndExtract(row.Website);
    if (!scraper.lastError) await this.send({kind:'scan',row:{...row,'All Email Addresses':emails.join('; ')},emails});
    return emails;
  }
  async close() { if(this.db?.end) await this.db.end(); }
}
module.exports={Bridge};
