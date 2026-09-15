const { config } = require('../config');
const { chromium } = require('playwright');
const { log, randomDelay } = require('./utils');
const { getEmailCategory } = require('./emailValidator');

class EmailScraper {
    constructor() {
        this.browser = null;
        this.context = null;
    }

    async launch() {
        log('Launching browser for email scraping...');
        this.browser = await chromium.launch({
            headless: config.headless, // Keep headful to avoid some bot detection
            args: ['--start-maximized']
        });
        this.context = await this.browser.newContext({
            userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36'
        });
        // Create a single persistent page
        this.page = await this.context.newPage();
    }

    async close() {
        if (this.browser) {
            await this.browser.close();
        }
    }

    /**
     * Check if we have at least one VALID email in the set
     * @param {Set<string>} emails
     */
    hasValidEmail(emails) {
        for (const email of emails) {
            if (getEmailCategory(email) === 'VALID') {
                return true;
            }
        }
        return false;
    }

    async visitAndExtract(url) {
        const emails = new Set();
        this.lastError = null;

        try {
            // Reuse the existing page
            const page = this.page;
            log(`Visiting: ${url}`);

            // Set a timeout for navigation
            await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
            await randomDelay(1000, 2000);

            // 1. Scan Homepage
            const homeEmails = await this.extractEmailsFromPage(page);
            homeEmails.forEach(e => emails.add(e));

            // SMART SCAN LOGIC:
            // Stop ONLY if we found a VALID email.
            // If we found NO emails OR only INVALID emails, keep looking.

            if (!this.hasValidEmail(emails)) {
                log('  -> Only generic/invalid emails found (or none). Checking sub-pages...');

                // 2. Look for Contact or About pages
                const homeUrl = page.url();
                const contactLinks = await page.locator('a[href*="contact"], a[href*="about"], a:has-text("Contact"), a:has-text("About")').evaluateAll(links => links.map(a => a.href));

                // Limit to checking 1-2 relevant links to save time
                for (let i = 0; i < Math.min(contactLinks.length, 2); i++) {
                    const href = contactLinks[i];

                    if (href) {
                        try {
                            const absoluteUrl = new URL(href, homeUrl);
                            const currentUrl = new URL(page.url());

                            // Clear hashes to avoid re-visiting the same page (e.g. #contact)
                            absoluteUrl.hash = '';
                            currentUrl.hash = '';

                            if (['http:', 'https:'].includes(absoluteUrl.protocol) && absoluteUrl.origin === new URL(homeUrl).origin && absoluteUrl.toString() !== currentUrl.toString()) {
                                log(`Checking sub-page: ${absoluteUrl.toString()}`);
                                await page.goto(absoluteUrl.toString(), { waitUntil: 'domcontentloaded', timeout: 20000 });
                                await randomDelay(1000, 1500);
                                const subPageEmails = await this.extractEmailsFromPage(page);
                                subPageEmails.forEach(e => emails.add(e));

                                // If we found a valid email now, we can stop
                                if (this.hasValidEmail(emails)) break;
                            }
                        } catch (err) {
                            this.lastError = 'SUBPAGE_FETCH_FAILED';
                        }
                    }
                }
            }

        } catch (error) {
            this.lastError = 'WEBSITE_FETCH_FAILED';
            log('Website fetch failed', { stage: 'email_scan' }, 'warn');
        }
        // Do NOT close the page here, as we reuse it

        return Array.from(emails);
    }

    async extractEmailsFromPage(page) {
        const found = new Set();
        try {
            // Get full page content
            const content = await page.content();
            const bodyText = await page.evaluate(() => document.body.innerText);

            // Regex for email
            const emailRegex = /[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9.-]*[a-zA-Z0-9])?\.[a-zA-Z]{2,63}\b/g;

            // Search in HTML content (covers mailto links) and visible text
            const matches = [...(content.match(emailRegex) || []), ...(bodyText.match(emailRegex) || [])];

            matches.forEach(email => {
                // Basic filtering to remove common false positives like image extensions or invalid domains
                if (!email.match(/\.(png|jpg|jpeg|gif|css|js|svg|webp|woff|woff2|ttf|ico)$/i)) {
                    found.add(email.toLowerCase());
                }
            });

        } catch (e) {
            this.lastError = 'EMAIL_EXTRACTION_FAILED';
            log('Email extraction failed', { stage: 'email_scan' }, 'warn');
        }
        return Array.from(found);
    }
}

module.exports = EmailScraper;
