const fs = require('fs');
const csv = require('csv-parser');
const path = require('path');
const readline = require('readline');
const { createObjectCsvWriter } = require('csv-writer');
const PNF = require('google-libphonenumber').PhoneNumberFormat;
const phoneUtil = require('google-libphonenumber').PhoneNumberUtil.getInstance();
const EmailScraper = require('./src/emailScraper');
const { Bridge } = require('./src/storage/bridge');
const { log } = require('./src/utils');
const { getEmailCategory, getRejectionReason } = require('./src/emailValidator');

/**
 * Parse phone number to detect mobile
 * @param {string} rawNumber
 * @param {string} countryCode Default 'US' (should ideally come from address)
 */
function parsePhone(rawNumber, countryCode = 'US') {
    if (!rawNumber) return { formatted: '', isMobile: false };

    try {
        // Basic cleanup
        const cleanNumber = rawNumber.replace(/[^\d+]/g, '');

        // If it starts with +, use that for country detection
        const number = phoneUtil.parseAndKeepRawInput(rawNumber, rawNumber.startsWith('+') ? undefined : countryCode);

        const type = phoneUtil.getNumberType(number);
        const isMobile = type === require('google-libphonenumber').PhoneNumberType.MOBILE;

        let formatted = phoneUtil.format(number, PNF.E164);

        // SAFETY: Ensure it starts with + (E.164 should, but just in case)
        if (!formatted.startsWith('+')) {
            formatted = '+' + formatted;
        }

        return {
            formatted: formatted,
            isMobile
        };
    } catch (e) {
        // Return original if parsing fails
        return { formatted: rawNumber, isMobile: false };
    }
}

/**
 * Extract First and Last Name from email
 * @param {string} email
 */
function extractName(email) {
    if (!email) return { firstName: '', lastName: '' };

    try {
        const localPart = email.split('@')[0];
        // Split by dot, underscore, or hyphen
        const parts = localPart.split(/[._-]/);

        const firstName = parts[0] ? parts[0].charAt(0).toUpperCase() + parts[0].slice(1) : '';
        const lastName = parts[1] ? parts[1].charAt(0).toUpperCase() + parts[1].slice(1) : '';

        // Filter out if it looks like a role (info, admin, etc.)
        const commonRoles = ['info', 'contact', 'admin', 'support', 'sales', 'office', 'hello'];
        if (commonRoles.includes(firstName.toLowerCase())) {
            return { firstName: '', lastName: '' };
        }

        return { firstName, lastName };
    } catch (e) {
        return { firstName: '', lastName: '' };
    }
}

/**
 * Creates a CSV writer with the new column structure
 * @param {string} filePath
 */
function createNewWriter(filePath) {
    const header = [
        { id: 'Note', title: 'Note' },
        { id: 'Company Name', title: 'Company Name' },
        { id: 'Website Address', title: 'Website Address' },
        { id: 'Phone Number', title: 'Phone Number' },
        { id: 'Mobile Number', title: 'Mobile Number' },
        { id: 'All Email Addresses', title: 'All Email Addresses' },
        { id: 'Contact Email', title: 'Contact Email' },
        { id: 'First Name', title: 'First Name' },
        { id: 'Last Name', title: 'Last Name' },
        { id: 'Google Map Link', title: 'Google Map Link' },
        { id: 'Business Type', title: 'Business Type' },
        { id: 'Address', title: 'Address' },
        { id: 'City', title: 'City' },
        { id: 'Country', title: 'Country' },
        { id: 'Rating', title: 'Rating' },
        { id: 'Review Count', title: 'Review Count' },
        { id: 'Rejection Reason', title: 'Rejection Reason' }
    ];

    return createObjectCsvWriter({
        path: filePath,
        header: header,
        append: false
    });
}

async function processLeads(inputFile, outputDir = '.', options = {}) {
    const leads = [];

    // Read CSV
    log(`Reading leads from ${inputFile}...`);
    await new Promise((resolve, reject) => {
        fs.createReadStream(inputFile)
            .pipe(csv())
            .on('data', (data) => leads.push(data))
            .on('end', resolve)
            .on('error', reject);
    });

    log(`Loaded ${leads.length} leads.`);

    if (leads.length === 0) {
        log('No leads found to process.');
        return;
    }

    const scraper = options.scraper || new EmailScraper();
    const bridge = options.bridge || new Bridge();
    try {
    await scraper.launch();

    const foundPath = path.join(outputDir, 'emails_found.csv');
    const invalidPath = path.join(outputDir, 'invalid_emails.csv');
    const notFoundPath = path.join(outputDir, 'emails_not_found.csv');
    const noWebsitePath = path.join(outputDir, 'no_website.csv');

    const foundWriter = createNewWriter(foundPath);
    const invalidWriter = createNewWriter(invalidPath);
    const notFoundWriter = createNewWriter(notFoundPath);
    const noWebsiteWriter = createNewWriter(noWebsitePath);

    let foundCount = 0;
    let invalidCount = 0;
    let notFoundCount = 0;
    let noWebsiteCount = 0;

    // Try to detect country from first record for phone parsing
    const defaultCountry = leads[0]?.Country || 'US';
    // Map country name to code if possible, but libphonenumber handles many formats automatically
    // For now we'll rely on the + prefix or default to US if ambiguous

    for (let i = 0; i < leads.length; i++) {
        options.signal?.throwIfAborted();
        const lead = leads[i];
        await bridge.send({ kind: 'lead', row: lead, provider: 'google_maps' });

        // Map original columns to new structure
        // Note: 'Business Type' in input is the Keyword (e.g. "Marketing Agency")
        // 'Description' in input is the Google Maps category

        const websiteKey = Object.keys(lead).find(k => k.toLowerCase() === 'website');
        const website = websiteKey ? lead[websiteKey] : '';
        const nameKey = Object.keys(lead).find(k => k.toLowerCase().includes('name'));
        const name = nameKey ? lead[nameKey] : 'Unknown Business';

        // Parse Phone
        const rawPhone = lead['Phone Number'] || '';
        const countryCodes = { 'United States': 'US', 'United Kingdom': 'GB', 'Australia': 'AU', US:'US', GB:'GB', AU:'AU' };
        const phoneData = parsePhone(rawPhone, countryCodes[lead.Country] || 'US');

        // Base record structure
        const baseRecord = {
            'Note': lead['Business Type'] || '', // Original keyword
            'Company Name': lead['Business Name'],
            'Website Address': website,
            'Phone Number': phoneData.isMobile ? '' : (phoneData.formatted || rawPhone),
            'Mobile Number': phoneData.isMobile ? phoneData.formatted : '',
            'Google Map Link': lead['Map Link'],
            'Business Type': lead['Description'], // Google Maps category
            'Address': lead['Address'],
            'City': lead['City'],
            'Country': lead['Country'],
            'Rating': lead['Rating'],
            'Review Count': lead['Review Count'],
            'All Email Addresses': '',
            'Contact Email': '',
            'First Name': '',
            'Last Name': '',
            'Rejection Reason': ''
        };

        log(`Processing (${i + 1}/${leads.length}): ${name}`);

        if (!website) {
            log(`  -> No website listed.`);
            await noWebsiteWriter.writeRecords([baseRecord]);
            noWebsiteCount++;
            continue;
        }

        const emails = await bridge.emails({ ...lead, Website: website }, scraper);

        if (emails.length > 0) {
            // Validate emails
            const validEmails = [];
            const invalidEmails = [];

            for (const email of emails) {
                const category = getEmailCategory(email);
                if (category === 'VALID') {
                    validEmails.push(email);
                } else {
                    const reason = getRejectionReason(email);
                    invalidEmails.push({ email, reason });
                }
            }

            // Update record with all emails
            baseRecord['All Email Addresses'] = emails.join('; ');

            // EXCLUSIVE LIST LOGIC:
            // 1. If ANY valid email -> emails_found.csv (ONLY)
            // 2. If NO valid but HAS invalid -> invalid_emails.csv (ONLY)
            // 3. If NO emails -> emails_not_found.csv

            if (validEmails.length > 0) {
                log(`  -> Found VALID emails: ${validEmails.join(', ')}`);

                baseRecord['Contact Email'] = validEmails.join('; ');

                // Extract name from the first valid email
                const nameData = extractName(validEmails[0]);
                baseRecord['First Name'] = nameData.firstName;
                baseRecord['Last Name'] = nameData.lastName;

                await foundWriter.writeRecords([baseRecord]);
                foundCount++;

            } else if (invalidEmails.length > 0) {
                const reasons = invalidEmails.map(e => `${e.email}: ${e.reason}`).join('; ');
                const emailStr = invalidEmails.map(e => e.email).join('; ');

                log(`  -> Found INVALID emails: ${emailStr}`);

                baseRecord['Rejection Reason'] = reasons;

                await invalidWriter.writeRecords([baseRecord]);
                invalidCount++;

            } else {
                // Should theoretically not happen if emails.length > 0, but safe fallback
                log(`  -> No usable emails found.`);
                await notFoundWriter.writeRecords([baseRecord]);
                notFoundCount++;
            }

        } else {
            log(`  -> No emails found.`);
            await notFoundWriter.writeRecords([baseRecord]);
            notFoundCount++;
        }
    }

    log('------------------------------------------------');
    log('Enrichment Complete!');
    log(`Emails Found (Valid): ${foundCount} (Saved to ${foundPath})`);
    log(`Emails Invalid/Generic: ${invalidCount} (Saved to ${invalidPath})`);
    log(`Emails Not Found: ${notFoundCount} (Saved to ${notFoundPath})`);
    log(`No Website: ${noWebsiteCount} (Saved to ${noWebsitePath})`);
    } finally {
        await scraper.close().catch(() => {});
        if (!options.bridge) await bridge.close();
    }
}

// Standalone execution
if (require.main === module) {
    const rl = readline.createInterface({
        input: process.stdin,
        output: process.stdout
    });

    rl.question('Enter input CSV filename (e.g., leads_Furniture_in_New_York.csv): ', async (filename) => {
        if (!filename) {
            console.log('Filename is required!');
            rl.close();
            return;
        }

        if (!fs.existsSync(filename)) {
            console.log(`File ${filename} not found!`);
            rl.close();
            return;
        }

        try {
            await processLeads(filename);
        } catch (error) {
            log('Enrichment failed', {stage:'enrichment'}, 'error');
            process.exitCode = 1;
        } finally {
            rl.close();
        }
    });
}

module.exports = { processLeads, parsePhone, extractName };
