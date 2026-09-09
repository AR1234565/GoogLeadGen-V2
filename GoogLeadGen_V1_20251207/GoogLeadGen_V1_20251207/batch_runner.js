const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const readline = require('readline');

const KEYWORDS_FILE = 'keywords.txt';
const PROGRESS_FILE = 'progress.log';
const PIPELINE_SCRIPT = 'pipeline.js';

// Track the current batch run folder
let currentBatchFolder = null;

const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
});

function getProcessedKeywords() {
    if (!fs.existsSync(PROGRESS_FILE)) return new Set();
    const content = fs.readFileSync(PROGRESS_FILE, 'utf-8');
    return new Set(content.split('\n').map(k => k.trim()).filter(k => k));
}

function appendToProgress(keyword) {
    fs.appendFileSync(PROGRESS_FILE, `${keyword}\n`);
}

/**
 * Recursively find all CSV files in a directory
 */
function findAllCsvFiles(dir, fileList = []) {
    try {
        const files = fs.readdirSync(dir);
        files.forEach(file => {
            const filePath = path.join(dir, file);
            const stat = fs.statSync(filePath);

            if (stat.isDirectory()) {
                findAllCsvFiles(filePath, fileList);
            } else if (stat.isFile() && file.endsWith('.csv')) {
                fileList.push(filePath);
            }
        });
    } catch (error) {
        console.error(`Error reading directory ${dir}:`, error.message);
    }
    return fileList;
}

/**
 * Group CSV files by their filename (basename)
 */
function groupCsvFilesByName(csvFiles) {
    const groups = {};

    csvFiles.forEach(filePath => {
        const filename = path.basename(filePath);
        if (!groups[filename]) {
            groups[filename] = [];
        }
        groups[filename].push(filePath);
    });

    return groups;
}

/**
 * Merge CSV files with the same name
 */
async function mergeCsvFilesByGroup(groups, outputDir) {
    console.log('\n================================================');
    console.log('Merging CSV files...');
    console.log('================================================\n');

    for (const [filename, files] of Object.entries(groups)) {
        if (files.length === 0) continue;

        // Skip if only one file, or if it's already a merged file
        if (files.length === 1 || filename.startsWith('merged_')) {
            console.log(`Skipping "${filename}" (${files.length} file)`);
            continue;
        }

        console.log(`\nMerging ${files.length} file(s) for: "${filename}"`);
        const outputFile = path.join(outputDir, `merged_${filename}`);

        let header = null;
        let totalRows = 0;
        const outputStream = fs.createWriteStream(outputFile);

        try {
            for (const filePath of files) {
                const fileStream = fs.createReadStream(filePath);
                const rl = readline.createInterface({
                    input: fileStream,
                    crlfDelay: Infinity
                });

                let isFirstLine = true;
                let fileRowCount = 0;

                for await (const line of rl) {
                    if (!line.trim()) continue;

                    if (isFirstLine) {
                        if (header === null) {
                            header = line;
                            outputStream.write(line + '\n');
                        } else if (line !== header) {
                            console.warn(`  ⚠ Header mismatch in ${filePath}`);
                        }
                        isFirstLine = false;
                    } else {
                        outputStream.write(line + '\n');
                        fileRowCount++;
                        totalRows++;
                    }
                }

                console.log(`  ✓ ${path.basename(path.dirname(filePath))}: ${fileRowCount} rows`);
            }

            outputStream.end();
            console.log(`  → Created: ${outputFile} (${totalRows} total rows)`);

        } catch (error) {
            console.error(`  ✗ Error merging ${filename}:`, error.message);
            outputStream.end();
        }
    }

    console.log('\n✓ CSV merging complete!\n');
}

async function runPipeline(keyword, maxResults, outputDir) {
    return new Promise((resolve, reject) => {
        console.log(`\n>>> Starting pipeline for: "${keyword}"`);

        const env = { ...process.env, BATCH_OUTPUT_DIR: outputDir };

        const child = spawn('node', [PIPELINE_SCRIPT], {
            stdio: ['pipe', 'inherit', 'inherit'],
            shell: true,
            env: env
        });

        // Feed inputs to the pipeline script
        // 1. Keyword
        child.stdin.write(`${keyword}\n`);

        // 2. Max Results (wait a bit to ensure prompt is ready, though usually not strictly necessary with stdin buffering)
        setTimeout(() => {
            child.stdin.write(`${maxResults}\n`);
            child.stdin.end();
        }, 1000);

        child.on('close', (code) => {
            if (code === 0) {
                console.log(`>>> Successfully processed: "${keyword}"`);
                resolve();
            } else {
                console.error(`>>> Pipeline failed for "${keyword}" with exit code ${code}`);
                reject(new Error(`Exit code ${code}`));
            }
        });

        child.on('error', (err) => {
            console.error('Failed to start pipeline process:', err);
            reject(err);
        });
    });
}

async function main() {
    if (!fs.existsSync(KEYWORDS_FILE)) {
        console.log(`Error: ${KEYWORDS_FILE} not found. Please create it with one keyword per line.`);
        process.exit(1);
    }

    const allKeywords = fs.readFileSync(KEYWORDS_FILE, 'utf-8')
        .split('\n')
        .map(k => k.trim())
        .filter(k => k && !k.startsWith('#')); // Ignore empty lines and comments

    if (allKeywords.length === 0) {
        console.log('No keywords found in keywords.txt');
        process.exit(0);
    }

    const processed = getProcessedKeywords();
    const pending = allKeywords.filter(k => !processed.has(k));

    console.log(`Found ${allKeywords.length} keywords.`);
    console.log(`${processed.size} already processed.`);
    console.log(`${pending.length} pending.`);

    if (pending.length === 0) {
        console.log('All keywords have been processed!');
        process.exit(0);
    }

    rl.question(`Enter max results per keyword (default 100): `, async (limitInput) => {
        const maxResults = parseInt(limitInput) || 100;
        rl.close();

        // 1. Create Batch Folder
        const firstLineKeyword = allKeywords[0];
        const keywordParts = firstLineKeyword.trim().split(/\s+/);
        const firstPart = keywordParts[0].replace(/[^a-zA-Z0-9]/g, '');
        const lastPart = keywordParts[keywordParts.length - 1].replace(/[^a-zA-Z0-9]/g, '');

        const now = new Date();
        const readableDate = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}_${String(now.getHours()).padStart(2, '0')}-${String(now.getMinutes()).padStart(2, '0')}`;

        const batchFolderName = `${firstPart}_${lastPart}_${readableDate}_result`;
        const batchResultDir = path.join(process.cwd(), 'batch_result');
        const currentBatchPath = path.join(batchResultDir, batchFolderName);

        if (!fs.existsSync(batchResultDir)) {
            fs.mkdirSync(batchResultDir);
        }
        if (!fs.existsSync(currentBatchPath)) {
            fs.mkdirSync(currentBatchPath);
            console.log(`\n>>> Created Batch Folder: ${currentBatchPath}`);
        }

        for (const keyword of pending) {
            let success = false;
            while (!success) {
                try {
                    // Pass the batch folder path to the pipeline script
                    await runPipeline(keyword, maxResults, currentBatchPath);
                    appendToProgress(keyword);
                    success = true;

                    // Optional: Add a small delay between runs
                    await new Promise(r => setTimeout(r, 2000));
                } catch (error) {
                    console.error(`\x1b[31m>>> Error processing "${keyword}": ${error.message}\x1b[0m`);
                    console.log(`\x1b[31m>>> Retrying in 60 seconds...\x1b[0m`);
                    await new Promise(r => setTimeout(r, 60000));
                }
            }
        }

        console.log('\n================================================');
        console.log('Batch Run Complete! All pending keywords processed.');
        console.log('================================================');

        // After batch completion, merge CSV files in the specific batch folder
        try {
            console.log(`\nProcessing batch folder: ${currentBatchPath}`);

            // Find all CSV files in this batch folder
            const allCsvFiles = findAllCsvFiles(currentBatchPath);

            if (allCsvFiles.length > 0) {
                console.log(`Found ${allCsvFiles.length} CSV file(s) to process`);

                // Group by filename
                const groups = groupCsvFilesByName(allCsvFiles);

                // Merge each group and save to the batch folder
                await mergeCsvFilesByGroup(groups, currentBatchPath);

                console.log('================================================');
                console.log('✓ All tasks completed successfully!');
                console.log(`✓ Merged files saved to: ${currentBatchPath}`);
                console.log('================================================');
            } else {
                console.log('No CSV files found to merge.');
            }

        } catch (error) {
            console.error('Error during CSV merging:', error.message);
            console.log('Batch processing completed, but merging failed.');
        }
    });
}

main();
