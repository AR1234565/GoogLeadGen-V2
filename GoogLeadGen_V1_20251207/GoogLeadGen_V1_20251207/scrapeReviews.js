const fs = require('fs');
const readline = require('readline');
const ReviewScraper = require('./src/reviewScraper');
const { log } = require('./src/utils');

const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
});

async function main() {
    rl.question('Enter search keyword (e.g., "Pizza in Soho"): ', async (keyword) => {
        if (!keyword) {
            console.log('Keyword is required!');
            rl.close();
            return;
        }

        rl.question('Enter max businesses to process (default 5): ', async (limitInput) => {
            const limit = parseInt(limitInput) || 5;

            rl.question('Enter max reviews per business (default 10): ', async (reviewLimitInput) => {
                const reviewLimit = parseInt(reviewLimitInput) || 10;

                const scraper = new ReviewScraper();

                try {
                    await scraper.launch();
                    await scraper.search(keyword);
                    await scraper.scrollResults(limit);

                    const data = await scraper.extractBusinessReviews(limit, reviewLimit);

                    const filename = `reviews_${keyword.replace(/[^a-z0-9]/gi, '_')}.json`;
                    fs.writeFileSync(filename, JSON.stringify(data, null, 2));

                    log(`Scraping complete! Saved ${data.length} businesses to ${filename}`);

                } catch (error) {
                    console.error('Error:', error);
                } finally {
                    await scraper.close();
                    rl.close();
                    process.exit(0);
                }
            });
        });
    });
}

main();
