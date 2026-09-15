const { createHash } = require('node:crypto');
const { getDomain } = require('tldts');
function hash(value) { return createHash('sha256').update(value).digest('hex'); }
function normalize(value) { return String(value || '').normalize('NFKC').trim().toLowerCase().replace(/\s+/g, ' '); }
const sharedHosts = new Set(['facebook.com','instagram.com','linkedin.com','yelp.com','google.com']);
function domainOf(value) {
  if (!value) return null;
  try {
    const url = new URL(/^[a-z]+:\/\//i.test(value) ? value : `https://${value}`);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return null;
    const domain = getDomain(url.hostname, { allowPrivateDomains: true }) || null;
    return sharedHosts.has(domain) ? null : domain;
  } catch { return null; }
}
function canonicalLead(row) {
  const name = String(row.name || row['Business Name'] || row['Company Name'] || '').trim();
  if (!name) throw new Error('MISSING_COMPANY_NAME');
  const website = String(row.website || row.Website || row['Website Address'] || '').trim();
  const domain = domainOf(website);
  if (website && !domain) {
    let shared = false;
    try { shared = sharedHosts.has(getDomain(new URL(website.includes('://') ? website : `https://${website}`).hostname)); } catch {}
    if (!shared) throw new Error('INVALID_WEBSITE');
  }
  const address = row.address || row.Address || '';
  const city = row.city || row.City || '';
  const country = row.country || row.Country || '';
  const mapLink = row.mapLink || row['Map Link'] || row['Google Map Link'] || '';
  // Missing locality must never collapse unrelated businesses with a common name.
  if (!domain && !address && !city && !mapLink) throw new Error('INSUFFICIENT_COMPANY_IDENTITY');
  const fallback = hash([normalize(name), normalize(address || city), normalize(country),
    address || city ? '' : mapLink].join('|'));
  return { name, domain, website, address, city, country, mapLink, fallback,
    normalizedName: normalize(name), phone: row.phone || row['Phone Number'] || row['Mobile Number'] || '',
    category: row.description || row.Description || (row['Company Name'] ? row['Business Type'] : '') || '',
    query: row.businessType || row.Note || row['Business Type'] || '' };
}
module.exports = { hash, normalize, domainOf, canonicalLead };
