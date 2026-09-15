const { randomUUID } = require('node:crypto');
const { canonicalLead, hash } = require('./identity');
const { transaction } = require('./database');
class Repository {
  constructor(db) { this.db = db; }
  async saveLead(row, provider = 'google_maps') {
    const lead = canonicalLead(row);
    return transaction(this.db, async db => {
      // Serialize identity resolution, including no-domain -> domain promotion.
      await db.query('SELECT pg_advisory_xact_lock(41002)');
      const identity = lead.domain ? `domain:${lead.domain}` : `local:${lead.fallback}`;
      let existing = (await db.query('SELECT * FROM companies WHERE identity_key=$1', [identity])).rows[0];
      if (!existing && lead.domain) {
        const candidate = (await db.query("SELECT * FROM companies WHERE identity_key=$1 AND domain IS NULL", [`local:${lead.fallback}`])).rows[0];
        if (candidate) {
          await db.query('UPDATE companies SET identity_key=$1, domain=$2 WHERE id=$3', [identity, lead.domain, candidate.id]);
          existing = candidate;
        }
      }
      if (existing && lead.domain) {
        const orphan = (await db.query('SELECT id FROM companies WHERE identity_key=$1 AND id<>$2', [`local:${lead.fallback}`,existing.id])).rows[0];
        if (orphan) await this.mergeCompany(db, orphan.id, existing.id);
      }
      // A later observation without a website can still resolve its known location.
      if (!existing && !lead.domain && lead.mapLink) {
        existing = (await db.query('SELECT c.* FROM companies c JOIN discovery_sources s ON s.company_id=c.id WHERE s.source_url=$1 ORDER BY s.updated_at DESC LIMIT 1', [lead.mapLink])).rows[0];
      }
      const id = existing?.id || randomUUID();
      await db.query(`INSERT INTO companies(id,identity_key,name,normalized_name,domain,website,country,city,industry)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT(id) DO UPDATE SET
        name=EXCLUDED.name, normalized_name=EXCLUDED.normalized_name,
        website=COALESCE(NULLIF(EXCLUDED.website,''),companies.website), updated_at=now()`,
        [id, existing?.identity_key && !lead.domain ? existing.identity_key : identity, lead.name,
          lead.normalizedName, lead.domain, lead.website, lead.country, lead.city, lead.category]);
      const locationKey = hash(lead.mapLink || [lead.address, lead.city, lead.country, lead.phone].join('|'));
      await db.query(`INSERT INTO company_locations(id,company_id,location_key,address,city,country,phone,source)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT(company_id,location_key)
        DO UPDATE SET phone=EXCLUDED.phone,address=EXCLUDED.address,city=EXCLUDED.city,country=EXCLUDED.country`,
        [randomUUID(), id, locationKey, lead.address, lead.city, lead.country, lead.phone, provider]);
      const sourceKey = hash([provider, lead.query, lead.mapLink || identity, locationKey].join('|'));
      await db.query(`INSERT INTO discovery_sources(id,company_id,provider,query,source_url,source_key,raw_reference)
        VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(source_key) DO UPDATE SET
        company_id=EXCLUDED.company_id,raw_reference=EXCLUDED.raw_reference,updated_at=now()`,
        [randomUUID(), id, provider, lead.query, lead.mapLink, sourceKey, JSON.stringify(lead)]);
      if (lead.phone) await this.channel(db, id, 'PHONE', lead.phone, 'UNKNOWN', provider);
      const emails = String(row['All Email Addresses'] || row['Email Address'] || '').split(';').map(e=>e.trim().toLowerCase()).filter(Boolean);
      for (const email of emails) {
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) continue;
        const local = email.split('@')[0];
        const classification = /^(info|contact|hello|office)$/.test(local) ? 'GENERIC' :
          /^(sales|marketing|support|hr|accounts|customerservice)$/.test(local) ? 'DEPARTMENT' : 'UNKNOWN';
        await this.channel(db, id, 'EMAIL', email, classification, provider);
      }
      await db.query(`INSERT INTO pipeline_jobs(id,company_id,stage,status,completed_at) VALUES($1,$2,'DISCOVERY','SUCCEEDED',now())
        ON CONFLICT(company_id,stage) DO NOTHING`, [randomUUID(),id]);
      return id;
    });
  }
  async mergeCompany(db, from, to) {
    // Domain resolution can join a previous no-website location to an already-known account.
    await db.query(`INSERT INTO company_locations(id,company_id,location_key,address,city,country,phone,source)
      SELECT gen_random_uuid(),$2,location_key,address,city,country,phone,source FROM company_locations WHERE company_id=$1
      ON CONFLICT(company_id,location_key) DO NOTHING`,[from,to]);
    const contacts=(await db.query('SELECT * FROM contacts WHERE company_id=$1',[from])).rows;
    for(const contact of contacts) {
      const same=(await db.query('SELECT id FROM contacts WHERE company_id=$1 AND contact_key=$2',[to,contact.contact_key])).rows[0];
      if(same) await db.query('UPDATE contact_channels SET contact_id=$1 WHERE contact_id=$2',[same.id,contact.id]);
      else await db.query('UPDATE contacts SET company_id=$1 WHERE id=$2',[to,contact.id]);
    }
    await db.query(`INSERT INTO contact_channels(id,company_id,contact_id,type,value,classification,verification_status,source)
      SELECT gen_random_uuid(),$2,contact_id,type,value,classification,verification_status,source FROM contact_channels WHERE company_id=$1
      ON CONFLICT(company_id,type,value) DO NOTHING`,[from,to]);
    await db.query('DELETE FROM contact_channels WHERE company_id=$1',[from]);
    await db.query('DELETE FROM contacts WHERE company_id=$1',[from]);
    await db.query(`UPDATE pipeline_jobs j SET company_id=$2 WHERE company_id=$1
      AND NOT EXISTS(SELECT 1 FROM pipeline_jobs target WHERE target.company_id=$2 AND target.stage=j.stage)`,[from,to]);
    await db.query('DELETE FROM pipeline_jobs WHERE company_id=$1',[from]);
    await db.query('UPDATE discovery_sources SET company_id=$1 WHERE company_id=$2',[to,from]);
    await db.query('DELETE FROM company_locations WHERE company_id=$1',[from]);
    await db.query('DELETE FROM companies WHERE id=$1',[from]);
  }
  async channel(db, id, type, value, classification, source) {
    await db.query(`INSERT INTO contact_channels(id,company_id,type,value,classification,source)
      VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(company_id,type,value) DO UPDATE SET classification=EXCLUDED.classification`,
      [randomUUID(),id,type,value,classification,source]);
  }
  async completed(campaign) {
    return new Set((await this.db.query('SELECT keyword FROM campaign_progress WHERE campaign_id=$1',[campaign])).rows.map(r=>r.keyword));
  }
  async completeKeyword(campaign, keyword, outputDir) {
    await this.db.query(`INSERT INTO campaign_progress(campaign_id,keyword,output_dir) VALUES($1,$2,$3)
      ON CONFLICT(campaign_id,keyword) DO UPDATE SET output_dir=EXCLUDED.output_dir,completed_at=now()`, [campaign,keyword,outputDir]);
  }
  async cache(domain, hours) {
    if (!hours) return null;
    const { rows } = await this.db.query(`SELECT j.result_json FROM pipeline_jobs j JOIN companies c ON c.id=j.company_id
      WHERE c.domain=$1 AND j.stage='EMAIL_SCAN' AND j.status='SUCCEEDED'
      AND j.completed_at > now()-($2 * interval '1 hour')`, [domain,hours]);
    return rows[0]?.result_json || null;
  }
  async saveScan(row, emails, observedAt = new Date().toISOString()) {
    const id = await this.saveLead(row);
    await this.db.query(`INSERT INTO pipeline_jobs(id,company_id,stage,status,result_json,completed_at)
      VALUES($1,$2,'EMAIL_SCAN','SUCCEEDED',$3,$4) ON CONFLICT(company_id,stage)
      DO UPDATE SET status='SUCCEEDED',result_json=EXCLUDED.result_json,completed_at=EXCLUDED.completed_at,locked_by=NULL,locked_at=NULL,last_error=NULL
      WHERE pipeline_jobs.completed_at IS NULL OR pipeline_jobs.completed_at <= EXCLUDED.completed_at`,
      [randomUUID(),id,JSON.stringify({ emails }),observedAt]);
  }
  async enqueue(companyId, stage) {
    return (await this.db.query(`INSERT INTO pipeline_jobs(id,company_id,stage) VALUES($1,$2,$3)
      ON CONFLICT(company_id,stage) DO UPDATE SET priority=pipeline_jobs.priority RETURNING *`, [randomUUID(),companyId,stage])).rows[0];
  }
  async claim(stage, worker, leaseSeconds = 300) {
    // Atomic competing-worker claim. Expired leases are recoverable after a crash.
    return (await this.db.query(`WITH candidate AS (
      SELECT id FROM pipeline_jobs WHERE stage=$1 AND (
        status='PENDING' OR (status='RETRY_WAIT' AND next_retry_at<=now()) OR
        (status='RUNNING' AND locked_at < now()-($3 * interval '1 second')))
      ORDER BY priority DESC,id FOR UPDATE SKIP LOCKED LIMIT 1)
      UPDATE pipeline_jobs j SET status='RUNNING',locked_by=$2,locked_at=now(),
      started_at=COALESCE(started_at,now()),attempt_count=attempt_count+1
      FROM candidate WHERE j.id=candidate.id RETURNING j.*`, [stage,worker,leaseSeconds])).rows[0] || null;
  }
  async finish(id, worker, attempt, result) {
    const r = await this.db.query(`UPDATE pipeline_jobs SET status='SUCCEEDED',result_json=$4,completed_at=now(),
      locked_at=NULL,locked_by=NULL WHERE id=$1 AND locked_by=$2 AND attempt_count=$3 AND status='RUNNING' RETURNING id`,
      [id,worker,attempt,JSON.stringify(result)]);
    if (!r.rows.length) throw new Error('JOB_LEASE_LOST');
  }
  async fail(id, worker, attempt, code, maxAttempts = 3) {
    const r = await this.db.query(`UPDATE pipeline_jobs SET status=CASE WHEN attempt_count >= $5 THEN 'MANUAL_REVIEW' ELSE 'RETRY_WAIT' END,
      next_retry_at=now()+(LEAST(3600,POWER(2,attempt_count))*interval '1 second'),last_error=$4,
      locked_at=NULL,locked_by=NULL WHERE id=$1 AND locked_by=$2 AND attempt_count=$3 AND status='RUNNING' RETURNING id`,
      [id,worker,attempt,String(code).slice(0,200),maxAttempts]);
    if (!r.rows.length) throw new Error('JOB_LEASE_LOST');
  }
}
module.exports = { Repository };
