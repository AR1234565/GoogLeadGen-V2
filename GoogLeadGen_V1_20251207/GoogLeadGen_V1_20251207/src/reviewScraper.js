const { chromium } = require('playwright');
const { randomDelay, log } = require('./utils');

class ReviewScraper {
    constructor() {
        this.browser = null;
        this.page = null;
        this.context = null;
    }

    async launch() {
        log('Launching browser for review scraping...');
        this.browser = await chromium.launch({
            headless: false,
            args: ['--start-maximized']
        });
        this.context = await this.browser.newContext({
            viewport: null,
            locale: 'en-US'
        });
        this.page = await this.context.newPage();
    }

    async close() {
        if (this.browser) await this.browser.close();
    }

    async search(keyword) {
        log(`Navigating to Google Maps and searching for "${keyword}"...`);
        await this.page.goto('https://www.google.com/maps', { waitUntil: 'domcontentloaded', timeout: 60000 });

        try {
            const consentButton = this.page.locator('button[aria-label="Accept all"]');
            if (await consentButton.isVisible()) {
                await consentButton.click();
                await randomDelay(500, 1000);
            }
        } catch (e) { }

        const searchInput = this.page.locator('#searchboxinput');
        await searchInput.fill(keyword);
        await this.page.keyboard.press('Enter');
        await this.page.waitForSelector('div[role="feed"]', { timeout: 10000 }).catch(() => log('Results feed not found immediately.'));
        await randomDelay(2000, 3000);
    }

    async scrollResults(maxResults = 5) {
        log('Scrolling to load businesses...');
        const feed = this.page.locator('div[role="feed"]');
        await feed.hover();

        let previousHeight = 0;
        let sameHeightCount = 0;

        while (true) {
            const count = await this.page.locator('div[role="article"]').count();
            if (count >= maxResults) break;

            await this.page.mouse.wheel(0, 5000);
            await randomDelay(1000, 2000);

            const currentHeight = await feed.evaluate(node => node.scrollHeight);
            if (currentHeight === previousHeight) {
                sameHeightCount++;
                if (sameHeightCount > 3) break;
            } else {
                sameHeightCount = 0;
            }
            previousHeight = currentHeight;

            if (await this.page.getByText("You've reached the end of the list").isVisible()) break;
        }
    }

    async extractBusinessReviews(limit = 5, maxReviewsPerBusiness = 10) {
        const results = this.page.locator('div[role="article"]');
        const count = await results.count();
        const businesses = [];

        log(`Found ${count} businesses. Extracting reviews for up to ${limit}...`);

        for (let i = 0; i < Math.min(count, limit); i++) {
            const result = results.nth(i);
            const name = await result.getAttribute('aria-label');

            log(`Processing (${i + 1}/${Math.min(count, limit)}): ${name}`);

            await result.scrollIntoViewIfNeeded();
            await result.click();
            await randomDelay(2000, 4000);

            const businessData = {
                businessName: name,
                address: '',
                city: '',
                country: '',
                website: '',
                phone: '',
                reviews: []
            };

            try {
                // Extract Address
                const addressBtn = this.page.locator('button[data-item-id="address"]');
                if (await addressBtn.count() > 0) {
                    let fullAddress = await addressBtn.getAttribute('aria-label');
                    fullAddress = fullAddress.replace('Address: ', '').trim();
                    businessData.address = fullAddress;

                    // Simple parsing for City/Country (heuristics)
                    const parts = fullAddress.split(',').map(p => p.trim());
                    if (parts.length > 0) {
                        businessData.country = parts[parts.length - 1];
                        // Try to find city (assuming it's not the last part, and maybe not a postcode)
                        // This is imperfect but a start.
                        if (parts.length > 1) {
                            // If second to last is a postcode (contains numbers), maybe take the one before?
                            // For now, let's just take the second to last as a candidate for city/region
                            businessData.city = parts[parts.length - 2];
                        }
                    }
                }

                // Extract Website
                const websiteLink = this.page.locator('a[data-item-id="authority"]');
                if (await websiteLink.count() > 0) {
                    businessData.website = await websiteLink.getAttribute('href');
                }

                // Extract Phone
                const phoneBtn = this.page.locator('button[data-item-id*="phone"]');
                if (await phoneBtn.count() > 0) {
                    let phoneLabel = await phoneBtn.getAttribute('aria-label');
                    businessData.phone = phoneLabel.replace('Phone: ', '').trim();
                }

                log(`    -> Details: ${businessData.address} | ${businessData.website} | ${businessData.phone}`);

            } catch (e) {
                log(`    -> Error extracting business details: ${e.message}`);
            }

            // Click Reviews Tab
            const reviewsTab = this.page.locator('button[role="tab"][aria-label*="Reviews"]');
            if (await reviewsTab.isVisible()) {
                await reviewsTab.click();
                await randomDelay(2000, 3000);

                // Wait for the reviews to actually load. Look for the "Sort" button or "All reviews" text
                try {
                    await this.page.waitForSelector('button[aria-label*="Sort"]', { timeout: 5000 });
                } catch (e) {
                    log('    -> Sort button not found, reviews might not have loaded.');
                }

                // Scroll Reviews
                // The scrollable container is usually the one containing the reviews.
                // We'll try to find the container by looking for the review elements first.
                const reviewSelector = 'div.jftiEf'; // Common class for review card

                try {
                    await this.page.waitForSelector(reviewSelector, { timeout: 5000 });
                } catch (e) {
                    log('    -> No review cards found initially.');
                }

                // Find the scrollable parent
                // We can just scroll the specific element that has "overflow-y: auto" or similar, 
                // but hovering and wheeling usually works if we hover over the right place.
                // Let's hover over the first review.
                const firstReview = this.page.locator(reviewSelector).first();
                if (await firstReview.isVisible()) {
                    await firstReview.hover();

                    let reviewCount = 0;
                    let scrollAttempts = 0;

                    while (reviewCount < maxReviewsPerBusiness && scrollAttempts < 10) {
                        reviewCount = await this.page.locator(reviewSelector).count();
                        if (reviewCount >= maxReviewsPerBusiness) break;

                        await this.page.mouse.wheel(0, 3000);
                        await randomDelay(1000, 1500);
                        scrollAttempts++;
                    }

                    // Extract Reviews
                    const reviewElements = await this.page.locator(reviewSelector).all();
                    log(`    -> Found ${reviewElements.length} review elements.`);

                    for (const reviewEl of reviewElements.slice(0, maxReviewsPerBusiness)) {
                        try {
                            // User
                            let user = await reviewEl.locator('.d4r55').innerText().catch(() => '');
                            if (!user) user = await reviewEl.getAttribute('aria-label'); // Sometimes the card label has the name

                            // Rating
                            let rating = await reviewEl.locator('span[role="img"]').getAttribute('aria-label').catch(() => '');

                            // Text
                            let text = await reviewEl.locator('.wiI7pd').innerText().catch(() => '');

                            // Date
                            let date = await reviewEl.locator('.rsqaWe').first().innerText().catch(() => '');

                            log(`      -> Extracted: ${user} (${rating})`);

                            businessData.reviews.push({
                                user,
                                rating: rating ? rating.split(' ')[0] : '?',
                                text,
                                date
                            });
                        } catch (e) {
                            log(`      -> Error extracting review: ${e.message}`);
                        }
                    }
                } else {
                    log('    -> No reviews visible to scroll.');
                }
            } else {
                log('  -> No reviews tab found.');
            }

            businesses.push(businessData);

            // Go back to results list if needed? 
            // Actually, clicking another result usually works, but sometimes we need to close the panel or click "Back"
            // For safety, let's try to find the "Back to results" button if the layout shifted
            const backButton = this.page.locator('button[aria-label="Back"]');
            if (await backButton.isVisible()) {
                await backButton.click();
                await randomDelay(1000, 2000);
            }
        }

        return businesses;
    }
}

module.exports = ReviewScraper;
