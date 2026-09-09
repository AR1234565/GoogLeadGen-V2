const { chromium } = require('playwright');
const { randomDelay, log } = require('./utils');

class GoogleMapsScraper {
    constructor() {
        this.browser = null;
        this.page = null;
        this.context = null;
    }

    async launch() {
        log('Launching browser...');
        this.browser = await chromium.launch({
            headless: false, // Useful for debugging and avoiding some bot detection
            args: ['--start-maximized']
        });
        this.context = await this.browser.newContext({
            viewport: null,
            locale: 'en-US'
        });
        this.page = await this.context.newPage();
    }

    async close() {
        log('Closing browser...');
        if (this.browser) await this.browser.close();
    }

    async dismissConsent() {
        const consentSelectors = [
            'button[aria-label="Accept all"]',
            'button[aria-label="Accept All"]',
            'button:has-text("Accept all")',
            'button:has-text("I agree")',
            'button:has-text("Agree")',
            'form[action*="consent"] button[aria-label*="Accept"]'
        ];

        for (const selector of consentSelectors) {
            try {
                const btn = this.page.locator(selector).first();
                if (await btn.isVisible({ timeout: 1500 })) {
                    await btn.click();
                    await randomDelay(500, 1000);
                    return;
                }
            } catch (e) {
                // try next
            }
        }

        // Consent can also appear in an iframe
        for (const frame of this.page.frames()) {
            try {
                const btn = frame.locator('button[aria-label="Accept all"], button:has-text("Accept all")').first();
                if (await btn.isVisible({ timeout: 1000 })) {
                    await btn.click();
                    await randomDelay(500, 1000);
                    return;
                }
            } catch (e) {
                // ignore
            }
        }
    }

    async search(keyword) {
        log(`Navigating to Google Maps and searching for "${keyword}"...`);

        // Direct search URL is more reliable than filling #searchboxinput
        const searchUrl = `https://www.google.com/maps/search/${encodeURIComponent(keyword)}`;
        await this.page.goto(searchUrl, { waitUntil: 'domcontentloaded', timeout: 60000 });
        await this.dismissConsent();

        // If consent redirected us away, go back to search
        if (!this.page.url().includes('google.com/maps')) {
            await this.page.goto(searchUrl, { waitUntil: 'domcontentloaded', timeout: 60000 });
            await this.dismissConsent();
        }

        // Wait for either results feed or search box (fallback fill if land on home)
        const feedVisible = await this.page.waitForSelector('div[role="feed"]', { timeout: 15000 }).then(() => true).catch(() => false);
        if (!feedVisible) {
            const searchInput = this.page.locator('#searchboxinput');
            try {
                await searchInput.waitFor({ state: 'visible', timeout: 20000 });
                await searchInput.fill(keyword);
                await this.page.keyboard.press('Enter');
                await this.page.waitForSelector('div[role="feed"]', { timeout: 15000 }).catch(() => log('Results feed not found immediately.'));
            } catch (e) {
                throw new Error(`Google Maps search UI did not load (no feed or search box). URL: ${this.page.url()}`);
            }
        }

        await randomDelay(2000, 3000);
    }

    async scrollResults(maxResults = 20) {
        log('Scrolling to load more results...');
        const feed = this.page.locator('div[role="feed"]');

        // We need to hover over the feed to scroll it
        await feed.hover();

        let previousHeight = 0;
        let sameHeightCount = 0;

        while (true) {
            const placeCount = await this.page.locator('div[role="feed"] a[href*="/maps/place/"]').count();
            const articleCount = await this.page.locator('div[role="feed"] div[role="article"]').count();
            const count = Math.max(placeCount, articleCount);
            if (count >= maxResults) break;

            await this.page.mouse.wheel(0, 5000);
            await randomDelay(1000, 2000);

            const currentHeight = await feed.evaluate(node => node.scrollHeight);
            if (currentHeight === previousHeight) {
                sameHeightCount++;
                if (sameHeightCount > 3) break; // Stop if no more content loads
            } else {
                sameHeightCount = 0;
            }
            previousHeight = currentHeight;

            // Check if "You've reached the end of the list" is visible
            const endMessage = this.page.getByText("You've reached the end of the list");
            if (await endMessage.isVisible()) break;
        }

        const finalPlace = await this.page.locator('div[role="feed"] a[href*="/maps/place/"]').count();
        const finalArticle = await this.page.locator('div[role="feed"] div[role="article"]').count();
        log(`Finished scrolling. Found ${Math.max(finalPlace, finalArticle)} results.`);
    }

    async extractBusinessDetails(limit = 100, onLeadFound = null, businessType = '') {
        // Prefer place links in the results feed; role=article alone can match non-business UI
        let results = this.page.locator('div[role="feed"] a[href*="/maps/place/"]');
        let count = await results.count();
        if (count === 0) {
            results = this.page.locator('div[role="feed"] div[role="article"]');
            count = await results.count();
        }
        const leads = [];

        log(`Found ${count} potential leads. Extracting details for up to ${limit}...`);

        for (let i = 0; i < Math.min(count, limit); i++) {
            const result = results.nth(i);

            // Prefer aria-label from the place link; ignore generic labels like "Results"
            let listName = await result.getAttribute('aria-label');
            if (!listName || /^results$/i.test(listName.trim())) {
                listName = await result.locator('[aria-label]').first().getAttribute('aria-label').catch(() => null);
            }
            if (listName && /^results$/i.test(listName.trim())) {
                listName = null;
            }

            // Scroll result into view and click
            await result.scrollIntoViewIfNeeded();
            await result.click({ force: true });
            await randomDelay(1500, 3000); // Wait for details panel to load

            // Extract details from the main view (which updates after click)
            const details = await this.parseDetails();
            // Prefer details-panel name (h1), then list aria-label
            const panelName = details.name && !/^results$/i.test(details.name.trim()) ? details.name : null;
            details.name = panelName || listName || details.name || '';
            details.businessType = businessType; // Add business type
            leads.push(details);
            if (onLeadFound) await onLeadFound(details);
            log(`Extracted (${i + 1}/${Math.min(count, limit)}): ${details.name}`);
        }

        return leads;
    }

    async parseDetails() {
        const data = {
            businessType: '',
            name: '',
            address: '',
            city: '',
            country: '',
            phone: '',
            website: '',
            mobile: '',
            email: '', // Hard to get from Maps directly, usually requires visiting website
            owner: '', // Rarely available directly
            mapLink: this.page.url(),
            rating: '',
            reviews: '',
            description: '',
            extras: ''
        };

        try {
            // Name is usually in an h1 (fallback)
            if (!data.name) {
                data.name = await this.page.locator('h1').first().innerText().catch(() => '');
            }

            // Rating and reviews
            const ratingSection = this.page.locator('div[role="img"][aria-label*="stars"]');
            if (await ratingSection.isVisible()) {
                const ariaLabel = await ratingSection.getAttribute('aria-label');
                if (ariaLabel) {
                    data.rating = ariaLabel.split(' ')[0];

                    // Try multiple patterns for review count
                    const reviewPatterns = [
                        /\(([\d,]+)\)/,             // (1,234)
                        /([\d,]+)\s+reviews/i,      // 1,234 reviews
                        /([\d,]+)\s+votes/i         // 1,234 votes
                    ];

                    for (const pattern of reviewPatterns) {
                        const match = ariaLabel.match(pattern);
                        if (match) {
                            data.reviews = match[1];
                            break;
                        }
                    }
                }
            }

            // Fallback for reviews if not found in aria-label
            if (!data.reviews) {
                const reviewText = await this.page.locator('button[jsaction*="reviews"]').first().innerText().catch(() => '');
                if (reviewText) {
                    const match = reviewText.match(/([\d,]+)/);
                    if (match) data.reviews = match[1];
                }
            }

            // Address
            const addressBtn = this.page.locator('button[data-item-id="address"]');
            if (await addressBtn.isVisible()) {
                const ariaLabel = await addressBtn.getAttribute('aria-label');
                data.address = ariaLabel ? ariaLabel.replace('Address: ', '') : '';

                // Fallback: use text content if aria-label is missing
                if (!data.address) {
                    data.address = await addressBtn.innerText().catch(() => '');
                }

                const parts = data.address.split(',');
                if (parts.length > 1) {
                    data.country = parts[parts.length - 1].trim();
                    data.city = parts[parts.length - 2].trim();
                }
            }

            // Phone
            const phoneBtn = this.page.locator('button[data-item-id*="phone"]');
            if (await phoneBtn.isVisible()) {
                data.phone = await phoneBtn.getAttribute('aria-label').then(s => s.replace('Phone: ', ''));
            }

            // Website
            const websiteBtn = this.page.locator('a[data-item-id="authority"]');
            if (await websiteBtn.isVisible()) {
                data.website = await websiteBtn.getAttribute('href');
            }

            // Description (sometimes in "About") - this is harder to pinpoint without specific selectors
            // We'll leave it empty for now or try to grab the category
            const categoryBtn = this.page.locator('button[jsaction*="category"]');
            if (await categoryBtn.isVisible()) {
                data.description = await categoryBtn.innerText();
            }

        } catch (error) {
            log(`Error parsing details: ${error.message}`);
        }

        return data;
    }
}

module.exports = GoogleMapsScraper;
