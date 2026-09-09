const fs = require('fs');
const path = require('path');
const readline = require('readline');
const GoogleMapsScraper = require('./src/scraper');
const { initCsvWriter } = require('./src/csvHelper');
const { processLeads } = require('./enrich');
const { log } = require('./src/utils');

const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
});

function sanitizeFilename(name) {
    return name.replace(/[^a-z0-9]/gi, '_').toLowerCase();
}

async function main() {
    rl.question('Enter search keyword (e.g., "Luxury furniture london"): ', async (keyword) => {
        if (!keyword) {
            console.log('Keyword is required!');
            rl.close();
            return;
        }

        rl.question('Enter max results to scrape (default 100): ', async (limitInput) => {
            const limit = parseInt(limitInput) || 100;

            // 1. Create Output Directory
            const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
            const sanitizedKeyword = sanitizeFilename(keyword);

            let parentDir;

            // Check if running from batch runner with a specific output dir
            if (process.env.BATCH_OUTPUT_DIR) {
                parentDir = process.env.BATCH_OUTPUT_DIR;
                if (!fs.existsSync(parentDir)) {
                    fs.mkdirSync(parentDir, { recursive: true });
                }
            } else {
                // Standalone run - create default batch_result structure
                const batchResultDir = path.join(process.cwd(), 'batch_result');
                if (!fs.existsSync(batchResultDir)) {
                    fs.mkdirSync(batchResultDir);
                    log(`Created batch_result directory`);
                }

                // Group by first word for standalone runs
                const firstWord = keyword.trim().split(/\s+/)[0].toLowerCase().replace(/[^a-z0-9]/gi, '_');
                parentDir = path.join(batchResultDir, `${firstWord}_${timestamp}_result`);
                if (!fs.existsSync(parentDir)) {
                    fs.mkdirSync(parentDir);
                    log(`Created keyword folder: ${parentDir}`);
                }
            }

            // Create the actual results folder inside the parent dir
            const outputDir = path.join(parentDir, `results_${timestamp}_${sanitizedKeyword}`);
            if (!fs.existsSync(outputDir)) {
                fs.mkdirSync(outputDir);
                log(`Created output directory: ${outputDir}`);
            }

            // 2. Setup Scraper
            const scraper = new GoogleMapsScraper();
            const leadsFile = path.join(outputDir, 'leads.csv');
            const csvWriter = initCsvWriter(leadsFile);

            let exitCode = 0;

            try {
                // 3. Run Scraper
                await scraper.launch();
                await scraper.search(keyword);
                await scraper.scrollResults(limit);

                log('Extracting details...');
                // Pass keyword as businessType
                const leads = await scraper.extractBusinessDetails(limit, async (lead) => {
                    await csvWriter.writeRecords([lead]);
                }, keyword);

                log(`Scraping complete. ${leads.length} leads saved to ${leadsFile}`);
                await scraper.close();

                // 4. Run Enrichment
                if (leads.length > 0) {
                    log('Starting enrichment process...');
                    await processLeads(leadsFile, outputDir);
                } else {
                    log('No leads found, skipping enrichment.');
                }

                log('================================================');
                log(`Pipeline Complete! Check results in: ${outputDir}`);
                log('================================================');

            } catch (error) {
                console.error('An error occurred during the pipeline:', error);
                exitCode = 1;
                if (scraper.browser) await scraper.close();
            } finally {
                rl.close();
                process.exit(exitCode);
            }
        });
    });
}

main();
