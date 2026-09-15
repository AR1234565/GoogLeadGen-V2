/**
 * Email Validation Module
 * Shared logic for validating emails against Zoho Campaign and general marketing restrictions.
 */

// Patterns that are ALWAYS blocked by email marketing platforms
const RESTRICTED_PATTERNS = [
    // Standard group emails
    { pattern: /^info@/i, reason: 'Generic group email (info@)' },
    { pattern: /^contact@/i, reason: 'Generic group email (contact@)' },
    { pattern: /^hello@/i, reason: 'Generic group email (hello@)' },
    { pattern: /^support@/i, reason: 'Generic group email (support@)' },
    { pattern: /^sales@/i, reason: 'Generic group email (sales@)' },
    { pattern: /^admin@/i, reason: 'Generic group email (admin@)' },
    { pattern: /^office@/i, reason: 'Generic group email (office@)' },
    { pattern: /^team@/i, reason: 'Generic group email (team@)' },
    { pattern: /^enquir(y|ies)@/i, reason: 'Generic group email (enquiry@)' },
    { pattern: /^general@/i, reason: 'Generic group email (general@)' },
    { pattern: /^help@/i, reason: 'Generic group email (help@)' },
    { pattern: /^service@/i, reason: 'Generic group email (service@)' },
    { pattern: /^webmaster@/i, reason: 'Technical role (webmaster@)' },
    { pattern: /^postmaster@/i, reason: 'Technical role (postmaster@)' },
    { pattern: /^abuse@/i, reason: 'Technical role (abuse@)' },

    // No-reply addresses
    { pattern: /^noreply@/i, reason: 'No-reply address' },
    { pattern: /^no-reply@/i, reason: 'No-reply address' },
    { pattern: /^donotreply@/i, reason: 'No-reply address' },
    { pattern: /^do-not-reply@/i, reason: 'No-reply address' },

    // Department emails
    { pattern: /^hr@/i, reason: 'Department email (HR)' },
    { pattern: /^finance@/i, reason: 'Department email (Finance)' },
    { pattern: /^legal@/i, reason: 'Department email (Legal)' },
    { pattern: /^billing@/i, reason: 'Department email (Billing)' },
    { pattern: /^accounts@/i, reason: 'Department email (Accounts)' },
    { pattern: /^reception@/i, reason: 'Department email (Reception)' },
    { pattern: /^customerservice@/i, reason: 'Department email (Customer Service)' },
    { pattern: /^customer\.service@/i, reason: 'Department email (Customer Service)' },

    // Communication channels
    { pattern: /^newsletter@/i, reason: 'Communication channel (Newsletter)' },
    { pattern: /^marketing@/i, reason: 'Communication channel (Marketing)' },
    { pattern: /^press@/i, reason: 'Communication channel (Press)' },
    { pattern: /^media@/i, reason: 'Communication channel (Media)' },
    { pattern: /^news@/i, reason: 'Communication channel (News)' },

    // HR/Recruitment
    { pattern: /^career@/i, reason: 'Recruitment email' },
    { pattern: /^careers@/i, reason: 'Recruitment email' },
    { pattern: /^jobs@/i, reason: 'Recruitment email' },
    { pattern: /^recruitment@/i, reason: 'Recruitment email' },
    { pattern: /^hiring@/i, reason: 'Recruitment email' },
    { pattern: /^recruit@/i, reason: 'Recruitment email' },

    // Business/Corporate
    { pattern: /^business@/i, reason: 'Generic corporate email' },
    { pattern: /^corporate@/i, reason: 'Generic corporate email' },
    { pattern: /^company@/i, reason: 'Generic corporate email' },

    // Legal/Compliance
    { pattern: /^privacy@/i, reason: 'Legal/Compliance email' },
    { pattern: /^compliance@/i, reason: 'Legal/Compliance email' },
    { pattern: /^gdpr@/i, reason: 'Legal/Compliance email' },
    { pattern: /^dpo@/i, reason: 'Legal/Compliance email' },

    // Generic professional
    { pattern: /^work@/i, reason: 'Generic professional email' },
    { pattern: /^professional@/i, reason: 'Generic professional email' },
    { pattern: /^employee@/i, reason: 'Generic professional email' },
    { pattern: /^staff@/i, reason: 'Generic professional email' },

    // Automated actions
    { pattern: /^orders@/i, reason: 'Automated action (Orders)' },
    { pattern: /^order@/i, reason: 'Automated action (Order)' },
    { pattern: /^invoice@/i, reason: 'Automated action (Invoice)' },
    { pattern: /^invoices@/i, reason: 'Automated action (Invoices)' },
    { pattern: /^payment@/i, reason: 'Automated action (Payment)' },
    { pattern: /^payments@/i, reason: 'Automated action (Payments)' },

    // Technical/automated
    { pattern: /^mailer@/i, reason: 'Automated system' },
    { pattern: /^daemon@/i, reason: 'Automated system' },
    { pattern: /^bounce@/i, reason: 'Automated system' },
    { pattern: /^autorespond/i, reason: 'Automated system' },
    { pattern: /^robot@/i, reason: 'Automated system' },
    { pattern: /^bot@/i, reason: 'Automated system' },

    // Feedback/communication
    { pattern: /^feedback@/i, reason: 'Feedback channel' },
    { pattern: /^suggestions@/i, reason: 'Feedback channel' },
    { pattern: /^complaints@/i, reason: 'Feedback channel' },

    // Placeholder/Example emails
    { pattern: /^wordpress@/i, reason: 'Placeholder email (Wordpress)' },
    { pattern: /^example@/i, reason: 'Placeholder email' },
    { pattern: /^sample@/i, reason: 'Placeholder email' },
    { pattern: /^test@/i, reason: 'Placeholder email' },
    { pattern: /^user@/i, reason: 'Placeholder email' },
    { pattern: /^email@/i, reason: 'Placeholder email' },
    { pattern: /^name@/i, reason: 'Placeholder email' },
    { pattern: /^your@/i, reason: 'Placeholder email' },

    // Cloudflare privacy protection
    { pattern: /@cloudflare\.com$/i, reason: 'Cloudflare privacy protection' },

    // Generic placeholder domains
    { pattern: /@yourdomain\./i, reason: 'Placeholder domain' },
    { pattern: /@mydomain\./i, reason: 'Placeholder domain' },
    { pattern: /@domain\.com$/i, reason: 'Placeholder domain' },
    { pattern: /@email\.com$/i, reason: 'Placeholder domain' },
    { pattern: /@mysite\./i, reason: 'Placeholder domain' },
    { pattern: /@example\./i, reason: 'Placeholder domain' },
    { pattern: /@test\./i, reason: 'Placeholder domain' },
];

/**
 * Check if email is restricted
 * @param {string} email
 * @returns {boolean}
 */
function isZohoRestricted(email) {
    return RESTRICTED_PATTERNS.some(item => item.pattern.test(email));
}

/**
 * Get the reason why an email is restricted
 * @param {string} email
 * @returns {string|null} Reason or null if valid
 */
function getRejectionReason(email) {
    if (!isEmailSyntax(email)) return 'Invalid email syntax';
    const match = RESTRICTED_PATTERNS.find(item => item.pattern.test(email));
    return match ? match.reason : null;
}

/**
 * Categorize email
 * @param {string} email
 * @returns {'VALID'|'INVALID'}
 */
function isEmailSyntax(email) {
    return typeof email === 'string' && /^[^\s@]+@[^\s@]+\.[a-z]{2,63}$/i.test(email);
}

function getEmailCategory(email) {
    if (!isEmailSyntax(email) || isZohoRestricted(email)) {
        return 'INVALID';
    }
    return 'VALID';
}

module.exports = {
    isEmailSyntax,
    isZohoRestricted,
    getRejectionReason,
    getEmailCategory,
    RESTRICTED_PATTERNS
};
