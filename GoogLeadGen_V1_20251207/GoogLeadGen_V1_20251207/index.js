const readline = require('readline');
const GoogleMapsScraper = require('./src/scraper');
const { initCsvWriter } = require('./src/csvHelper');
const { log } = require('./src/utils');

const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
});

async function main() {
    rl.question('Enter search keyword (e.g., "Luxury furniture london"): ', async (keyword) => {
        if (!keyword) {
            console.log('Keyword is required!');
            rl.close();
            return;
        }

        const scraper = new GoogleMapsScraper();
        const csvWriter = initCsvWriter(`leads_${keyword.replace(/[^a-z0-9]/gi, '_')}.csv`);

        try {
            await scraper.launch();
            await scraper.search(keyword);

            // Scroll to load results (try to get as many as possible, e.g., 1000)
            await scraper.scrollResults(1000);

            // Extract details with incremental saving
            const leads = await scraper.extractBusinessDetails(1000, async (lead) => {
                await csvWriter.writeRecords([lead]);
            });

            log(`Scraping complete. Total leads: ${leads.length}`);
            log('Done! Check the CSV file.');

        } catch (error) {
            console.error('An error occurred:', error);
        } finally {
            await scraper.close();
            rl.close();
            process.exit(0);
        }
    });
}

main();
