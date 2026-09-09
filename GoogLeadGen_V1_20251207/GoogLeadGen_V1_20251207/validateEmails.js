const fs = require('fs');
const csv = require('csv-parser');
const { createObjectCsvWriter } = require('csv-writer');
const dns = require('dns').promises;

// ============================================
// CONFIGURATION
// ============================================
const TARGET_ROLES = ['ceo', 'cto', 'marketing']; // Configurable target roles
const INPUT_CSV = 'MarketingAgency/Finland-Verify-email/merged_output.csv';

// Three separate outputs for Zoho Campaign compliance
const OUTPUT_APPROVED = 'zoho_approved_emails.csv';    // High-confidence, safe to send
const OUTPUT_REVIEW = 'zoho_review_emails.csv';        // Medium-confidence, manual review needed
const OUTPUT_REJECTED = 'zoho_rejected_emails.csv';    // Low-confidence, will be blocked by Zoho

// ============================================
// EMAIL PATTERN DEFINITIONS
// ============================================

// ZOHO CAMPAIGN RESTRICTED PATTERNS (Will be rejected by all email marketing platforms)
const ZOHO_RESTRICTED_PATTERNS = [
    // Standard group emails (ALWAYS blocked)
    /^info@/i,
    /^contact@/i,
    /^hello@/i,
    /^support@/i,
    /^sales@/i,
    /^admin@/i,
    /^office@/i,
    /^team@/i,
    /^enquir(y|ies)@/i,
    /^general@/i,
    /^help@/i,
    /^service@/i,
    /^webmaster@/i,
    /^postmaster@/i,
    /^abuse@/i,

    // No-reply addresses (ALWAYS blocked)
    /^noreply@/i,
    /^no-reply@/i,
    /^donotreply@/i,
    /^do-not-reply@/i,

    // Department emails (usually blocked)
    /^hr@/i,
    /^finance@/i,
    /^legal@/i,
    /^billing@/i,
    /^accounts@/i,
    /^reception@/i,
    /^customerservice@/i,
    /^customer.service@/i,

    // Communication channels (blocked)
    /^newsletter@/i,
    /^marketing@/i,
    /^press@/i,
    /^media@/i,
    /^news@/i,

    // Technical/automated (blocked)
    /^mailer@/i,
    /^daemon@/i,
    /^bounce@/i,
    /^autorespond/i,
    /^robot@/i,
    /^bot@/i,

    // HR/Recruitment (MISSING - now added!)
    /^career@/i,
    /^careers@/i,
    /^jobs@/i,
    /^recruitment@/i,
    /^hiring@/i,
    /^recruit@/i,

    // Business/Corporate (MISSING - now added!)
    /^business@/i,
    /^corporate@/i,
    /^company@/i,

    // Legal/Compliance (MISSING - now added!)
    /^privacy@/i,
    /^compliance@/i,
    /^gdpr@/i,
    /^dpo@/i,

    // Generic professional (MISSING - now added!)
    /^work@/i,
    /^professional@/i,
    /^employee@/i,
    /^staff@/i,

    // Automated actions (MISSING - now added!)
    /^orders@/i,
    /^order@/i,
    /^invoice@/i,
    /^invoices@/i,
    /^payment@/i,
    /^payments@/i,

    // Feedback/communication
    /^feedback@/i,
    /^suggestions@/i,
    /^complaints@/i,

    // Placeholder/Example emails (MISSING - now added!)
    /^wordpress@/i,
    /^example@/i,
    /^sample@/i,
    /^test@/i,
    /^user@/i,
    /^email@/i,
    /^name@/i,
    /^your@/i,

    // Cloudflare privacy protection
    /@cloudflare\.com$/i,

    // Generic placeholder domains
    /@yourdomain\./i,
    /@mydomain\./i,
    /@domain\.com$/i,
    /@email\.com$/i,
    /@mysite\./i,
    /@example\./i,
    /@test\./i,
];

// Role-based emails (RISKY - may be blocked)
// These are standalone roles without personal names
const RISKY_ROLE_PATTERNS = [
    /^ceo@/i,
    /^cto@/i,
    /^cmo@/i,
    /^cfo@/i,
    /^president@/i,
    /^director@/i,
    /^manager@/i,
    /^head@/i,
    /^owner@/i,
    /^founder@/i,
];

// Personal email patterns (SAFE for Zoho - highest priority)
const PERSONAL_PATTERNS = [
    /^[a-z]+\.[a-z]+@/i,           // john.smith@
    /^[a-z]\.[a-z]+@/i,            // j.smith@
    /^[a-z]+_[a-z]+@/i,            // john_smith@
    /^[a-z]{3,}@/i,                 // john@ (3+ chars, common in small businesses) - FIXED!
];

// Role-based email patterns with names (safer than standalone roles)
const ROLE_PATTERNS = {
    ceo: [
        /^ceo@/i,
        /^chief.?executive@/i,
        /^founder@/i,
        /^owner@/i,
        /^president@/i,
    ],
    cto: [
        /^cto@/i,
        /^chief.?tech/i,
        /^tech.?director@/i,
        /^vp.?tech@/i,
        /^technology@/i,
    ],
    marketing: [
        /^cmo@/i,
        /^chief.?marketing@/i,
        /^head.?marketing@/i,
        /^marketing.?director@/i,
        /^marketing.?manager@/i,
    ],
};

// ============================================
// HELPER FUNCTIONS
// ============================================

/**
 * Check if email is restricted by Zoho Campaign
 */
function isZohoRestricted(email) {
    return ZOHO_RESTRICTED_PATTERNS.some(pattern => pattern.test(email));
}

/**
 * Check if email is a risky role-based email
 */
function isRiskyRole(email) {
    return RISKY_ROLE_PATTERNS.some(pattern => pattern.test(email));
}

/**
 * Check if email matches personal patterns
 */
function isPersonalPattern(email) {
    return PERSONAL_PATTERNS.some(pattern => pattern.test(email));
}

/**
 * Check if email has name structure (firstname.lastname or similar)
 */
function hasNameStructure(email) {
    const localPart = email.split('@')[0];
    // Check for dot, underscore, or dash separating two parts
    return /^[a-z]+[\._-][a-z]+$/i.test(localPart);
}

/**
 * Detect which role the email matches
 */
function detectRole(email, targetRoles) {
    for (const role of targetRoles) {
        if (ROLE_PATTERNS[role]) {
            const matches = ROLE_PATTERNS[role].some(pattern => pattern.test(email));
            if (matches) {
                return role.toUpperCase();
            }
        }
    }
    return null;
}

/**
 * Extract likely contact name from email
 */
function extractNameFromEmail(email) {
    const localPart = email.split('@')[0];

    // Check if it's a role-based email
    const role = detectRole(email, Object.keys(ROLE_PATTERNS));
    if (role) {
        return role;
    }

    // Try to extract name from personal pattern
    const name = localPart
        .replace(/[._-]/g, ' ')
        .split(' ')
        .map(word => word.charAt(0).toUpperCase() + word.slice(1))
        .join(' ');

    return name || localPart;
}

/**
 * Validate domain has MX records (DNS validation)
 */
async function validateDomain(email) {
    const domain = email.split('@')[1];
    if (!domain) return false;

    try {
        const mxRecords = await dns.resolveMx(domain);
        return mxRecords && mxRecords.length > 0;
    } catch (error) {
        return false;
    }
}

/**
 * Score an email based on Zoho Campaign compatibility
 */
function scoreEmail(email, targetRoles = ['ceo', 'cto', 'marketing']) {
    let score = 50; // Start with neutral score
    const localPart = email.split('@')[0].toLowerCase();

    // 1. CRITICAL: Zoho restricted (auto-reject)
    if (isZohoRestricted(email)) {
        return 0; // Guaranteed rejection
    }

    // 2. HIGH BONUS: Personal pattern (best for deliverability)
    if (isPersonalPattern(email)) {
        score += 40; // Increased bonus
    }

    // 3. BONUS: Has name structure
    if (hasNameStructure(email)) {
        score += 30; // Increased bonus
    }

    // 4. PENALTY: Risky role-based email (might be blocked)
    if (isRiskyRole(email)) {
        score -= 30; // Medium penalty
    }

    // 5. BONUS: Matches target role with personal structure
    const role = detectRole(email, targetRoles);
    if (role && hasNameStructure(email)) {
        score += 20; // Role + personal name = good
    } else if (role) {
        score -= 10; // Role without name = risky
    }

    // 6. BONUS: Shorter local parts often indicate higher-level contacts
    if (localPart.length < 10) {
        score += 10;
    }

    // 7. PENALTY: Very long local parts (likely automated/generic)
    if (localPart.length > 25) {
        score -= 20;
    }

    // 8. PENALTY: Contains numbers (often generic)
    if (/\d/.test(localPart)) {
        score -= 15; // Increased penalty
    }

    // 9. PENALTY: Multiple special characters (suspicious)
    const specialCharCount = (localPart.match(/[._-]/g) || []).length;
    if (specialCharCount > 3) {
        score -= 10;
    }

    // Clamp score between 0 and 100
    return Math.max(0, Math.min(100, score));
}

/**
 * Categorize email for Zoho Campaign
 */
function categorizeEmail(score, email) {
    // Rejected: Zoho restricted or very low score
    if (isZohoRestricted(email) || score < 40) {
        return 'REJECTED';
    }

    // Approved: High score and personal pattern
    if (score >= 70 && (isPersonalPattern(email) || hasNameStructure(email))) {
        return 'APPROVED';
    }

    // Review: Everything else needs manual check
    return 'REVIEW';
}

/**
 * Select the best email from a list
 */
async function selectBestEmail(emails, targetRoles) {
    const scoredEmails = [];

    for (const email of emails) {
        const score = scoreEmail(email, targetRoles);
        const role = detectRole(email, targetRoles);
        const name = extractNameFromEmail(email);
        const domainValid = await validateDomain(email);
        const category = categorizeEmail(score, email);
        const zohoRestricted = isZohoRestricted(email);

        scoredEmails.push({
            email,
            score,
            role,
            name,
            domainValid,
            category,
            zohoRestricted,
        });
    }

    // Sort by score (highest first)
    scoredEmails.sort((a, b) => b.score - a.score);

    // Return the best email
    return scoredEmails[0];
}

/**
 * Parse emails from CSV field (semicolon-separated)
 */
function parseEmails(emailField) {
    if (!emailField || emailField.trim() === '') {
        return [];
    }

    // Split by semicolon and clean up
    return emailField
        .split(';')
        .map(email => email.trim())
        .filter(email => email && email.includes('@'));
}

// ============================================
// MAIN PROCESSING
// ============================================

async function processCSV() {
    console.log('🚀 Starting Zoho Campaign email validation...\n');
    console.log(`📋 Target Roles: ${TARGET_ROLES.join(', ').toUpperCase()}`);
    console.log(`📂 Input File: ${INPUT_CSV}`);
    console.log(`📂 Output Files:`);
    console.log(`   ✅ ${OUTPUT_APPROVED} (Safe to send)`);
    console.log(`   ⚠️  ${OUTPUT_REVIEW} (Manual review needed)`);
    console.log(`   ❌ ${OUTPUT_REJECTED} (Will be blocked)\n`);

    const approvedResults = [];
    const reviewResults = [];
    const rejectedResults = [];

    const stats = {
        total: 0,
        withEmails: 0,
        withoutEmails: 0,
        approved: 0,
        review: 0,
        rejected: 0,
    };

    // Read CSV
    const rows = [];
    await new Promise((resolve, reject) => {
        fs.createReadStream(INPUT_CSV)
            .pipe(csv())
            .on('data', (row) => rows.push(row))
            .on('end', resolve)
            .on('error', reject);
    });

    console.log(`📊 Processing ${rows.length} companies...\n`);

    // Process each row
    for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        stats.total++;

        // Show progress
        if (i % 50 === 0) {
            console.log(`⏳ Progress: ${i}/${rows.length} (${Math.round((i / rows.length) * 100)}%)`);
        }

        const emailField = row['Email Address'] || '';
        const emails = parseEmails(emailField);

        if (emails.length === 0) {
            stats.withoutEmails++;
            const emptyResult = {
                ...row,
                'All Emails': '',
                'Selected Email': '',
                'Confidence Score': 0,
                'Category': 'NO_EMAIL',
                'Detected Role': '',
                'Contact Name': '',
                'Domain Valid': 'N/A',
                'Zoho Restricted': 'N/A',
            };
            rejectedResults.push(emptyResult);
            continue;
        }

        stats.withEmails++;

        // Select best email
        const best = await selectBestEmail(emails, TARGET_ROLES);

        const result = {
            ...row,
            'All Emails': emails.join('; '),
            'Selected Email': best.email,
            'Confidence Score': best.score,
            'Category': best.category,
            'Detected Role': best.role || 'Unknown',
            'Contact Name': best.name,
            'Domain Valid': best.domainValid ? 'Yes' : 'No',
            'Zoho Restricted': best.zohoRestricted ? 'Yes' : 'No',
        };

        // Categorize into appropriate list
        if (best.category === 'APPROVED') {
            approvedResults.push(result);
            stats.approved++;
        } else if (best.category === 'REVIEW') {
            reviewResults.push(result);
            stats.review++;
        } else {
            rejectedResults.push(result);
            stats.rejected++;
        }
    }

    // Prepare CSV headers
    const headers = [
        ...Object.keys(rows[0]).map(key => ({ id: key, title: key })),
        { id: 'All Emails', title: 'All Emails' },
        { id: 'Selected Email', title: 'Selected Email' },
        { id: 'Confidence Score', title: 'Confidence Score' },
        { id: 'Category', title: 'Category' },
        { id: 'Detected Role', title: 'Detected Role' },
        { id: 'Contact Name', title: 'Contact Name' },
        { id: 'Domain Valid', title: 'Domain Valid' },
        { id: 'Zoho Restricted', title: 'Zoho Restricted' },
    ];

    // Write approved emails
    if (approvedResults.length > 0) {
        const approvedWriter = createObjectCsvWriter({
            path: OUTPUT_APPROVED,
            header: headers,
        });
        await approvedWriter.writeRecords(approvedResults);
    }

    // Write review emails
    if (reviewResults.length > 0) {
        const reviewWriter = createObjectCsvWriter({
            path: OUTPUT_REVIEW,
            header: headers,
        });
        await reviewWriter.writeRecords(reviewResults);
    }

    // Write rejected emails
    if (rejectedResults.length > 0) {
        const rejectedWriter = createObjectCsvWriter({
            path: OUTPUT_REJECTED,
            header: headers,
        });
        await rejectedWriter.writeRecords(rejectedResults);
    }

    // Print summary
    console.log('\n✅ Zoho Campaign email validation complete!\n');
    console.log('📊 SUMMARY:');
    console.log('═════════════════════════════════════════════════════════');
    console.log(`Total Companies:        ${stats.total}`);
    console.log(`With Emails:            ${stats.withEmails} (${Math.round((stats.withEmails / stats.total) * 100)}%)`);
    console.log(`Without Emails:         ${stats.withoutEmails} (${Math.round((stats.withoutEmails / stats.total) * 100)}%)`);
    console.log('\n📧 EMAIL CATEGORIZATION (for Zoho Campaign):');
    console.log('─────────────────────────────────────────────────────────');
    console.log(`✅ APPROVED (Safe to Send):     ${stats.approved} (${Math.round((stats.approved / stats.total) * 100)}%)`);
    console.log(`   → High-confidence personal emails`);
    console.log(`   → Ready for Zoho Campaign upload`);
    console.log(`   → File: ${OUTPUT_APPROVED}\n`);

    console.log(`⚠️  REVIEW (Manual Check):       ${stats.review} (${Math.round((stats.review / stats.total) * 100)}%)`);
    console.log(`   → Role-based or medium confidence`);
    console.log(`   → May work but needs verification`);
    console.log(`   → File: ${OUTPUT_REVIEW}\n`);

    console.log(`❌ REJECTED (Will Be Blocked):  ${stats.rejected} (${Math.round((stats.rejected / stats.total) * 100)}%)`);
    console.log(`   → Group/generic emails (info@, contact@, etc.)`);
    console.log(`   → Zoho will reject these`);
    console.log(`   → File: ${OUTPUT_REJECTED}`);
    console.log('═════════════════════════════════════════════════════════');

    console.log('\n💡 RECOMMENDATION:');
    console.log(`   1. Upload ${OUTPUT_APPROVED} to Zoho Campaign immediately`);
    console.log(`   2. Manually review ${OUTPUT_REVIEW} before uploading`);
    console.log(`   3. Do NOT upload ${OUTPUT_REJECTED} - waste of credits`);
}

// Run the script
processCSV().catch(console.error);
