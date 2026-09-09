const fs = require('fs');
const path = require('path');
const readline = require('readline');

/**
 * Recursively find all CSV files with a specific name pattern in a directory
 * @param {string} dir - Directory to search
 * @param {string} fileName - CSV file name to search for (can include wildcards)
 * @param {Array} fileList - Accumulator for found files
 * @returns {Array} - List of file paths
 */
function findCsvFiles(dir, fileName, fileList = []) {
    try {
        const files = fs.readdirSync(dir);

        files.forEach(file => {
            const filePath = path.join(dir, file);
            const stat = fs.statSync(filePath);

            if (stat.isDirectory()) {
                // Recursively search in subdirectories
                findCsvFiles(filePath, fileName, fileList);
            } else if (stat.isFile()) {
                // Check if file matches the pattern
                if (matchesPattern(file, fileName)) {
                    fileList.push(filePath);
                }
            }
        });
    } catch (error) {
        console.error(`Error reading directory ${dir}:`, error.message);
    }

    return fileList;
}

/**
 * Check if filename matches the pattern (supports wildcards)
 * @param {string} filename - Actual filename
 * @param {string} pattern - Pattern to match (e.g., "*.csv" or "data.csv")
 * @returns {boolean}
 */
function matchesPattern(filename, pattern) {
    // Convert wildcard pattern to regex
    const regexPattern = pattern
        .replace(/\./g, '\\.')
        .replace(/\*/g, '.*')
        .replace(/\?/g, '.');

    const regex = new RegExp(`^${regexPattern}$`, 'i');
    return regex.test(filename);
}

/**
 * Parse CSV line respecting quoted fields
 * @param {string} line - CSV line
 * @returns {Array} - Array of values
 */
function parseCsvLine(line) {
    const result = [];
    let current = '';
    let inQuotes = false;

    for (let i = 0; i < line.length; i++) {
        const char = line[i];

        if (char === '"') {
            if (inQuotes && line[i + 1] === '"') {
                // Escaped quote
                current += '"';
                i++;
            } else {
                // Toggle quote state
                inQuotes = !inQuotes;
            }
        } else if (char === ',' && !inQuotes) {
            // End of field
            result.push(current.trim());
            current = '';
        } else {
            current += char;
        }
    }

    // Add last field
    result.push(current.trim());

    return result;
}

/**
 * Merge multiple CSV files into one
 * @param {Array} csvFiles - Array of CSV file paths
 * @param {string} outputFile - Output file path
 */
async function mergeCsvFiles(csvFiles, outputFile) {
    if (csvFiles.length === 0) {
        console.log('No CSV files found to merge.');
        return;
    }

    console.log(`Found ${csvFiles.length} CSV file(s) to merge:`);
    csvFiles.forEach((file, index) => {
        console.log(`  ${index + 1}. ${file}`);
    });

    let header = null;
    let totalRows = 0;
    const outputStream = fs.createWriteStream(outputFile);

    try {
        for (let i = 0; i < csvFiles.length; i++) {
            const filePath = csvFiles[i];
            console.log(`\nProcessing: ${filePath}`);

            const fileStream = fs.createReadStream(filePath);
            const rl = readline.createInterface({
                input: fileStream,
                crlfDelay: Infinity
            });

            let isFirstLine = true;
            let fileRowCount = 0;

            for await (const line of rl) {
                if (!line.trim()) continue; // Skip empty lines

                if (isFirstLine) {
                    if (header === null) {
                        // First file - save header and write it
                        header = line;
                        outputStream.write(line + '\n');
                        console.log(`  Header: ${line}`);
                    } else {
                        // Verify header matches
                        if (line !== header) {
                            console.warn(`  ⚠ Warning: Header mismatch in ${filePath}`);
                            console.warn(`    Expected: ${header}`);
                            console.warn(`    Found:    ${line}`);
                        }
                    }
                    isFirstLine = false;
                } else {
                    // Write data row
                    outputStream.write(line + '\n');
                    fileRowCount++;
                    totalRows++;
                }
            }

            console.log(`  Added ${fileRowCount} data row(s)`);
        }

        outputStream.end();

        console.log(`\n✓ Successfully merged ${csvFiles.length} file(s)`);
        console.log(`✓ Total data rows: ${totalRows}`);
        console.log(`✓ Output file: ${outputFile}`);

    } catch (error) {
        console.error('Error during merge:', error.message);
        outputStream.end();
    }
}

/**
 * Main function
 */
async function main() {
    const args = process.argv.slice(2);

    if (args.length < 2) {
        console.log('CSV Merger - Merge multiple CSV files into one');
        console.log('\nUsage:');
        console.log('  node mergeCsvs.js <folder_path> <csv_filename> [output_file]');
        console.log('\nArguments:');
        console.log('  folder_path   - Directory to search (including nested folders)');
        console.log('  csv_filename  - CSV file name to search for (supports wildcards)');
        console.log('  output_file   - (Optional) Output file path (default: merged_output.csv)');
        console.log('\nExamples:');
        console.log('  node mergeCsvs.js ./data leads.csv');
        console.log('  node mergeCsvs.js ./exports "*.csv" all_data.csv');
        console.log('  node mergeCsvs.js "C:\\Users\\Data" results.csv merged.csv');
        process.exit(1);
    }

    const folderPath = args[0];
    const csvFileName = args[1];
    const outputFile = args[2] || 'merged_output.csv';

    // Validate folder path
    if (!fs.existsSync(folderPath)) {
        console.error(`Error: Folder not found: ${folderPath}`);
        process.exit(1);
    }

    if (!fs.statSync(folderPath).isDirectory()) {
        console.error(`Error: Not a directory: ${folderPath}`);
        process.exit(1);
    }

    console.log('CSV Merger');
    console.log('==========');
    console.log(`Searching in: ${path.resolve(folderPath)}`);
    console.log(`Looking for: ${csvFileName}`);
    console.log(`Output file: ${path.resolve(outputFile)}`);
    console.log('\nScanning directories...\n');

    // Find all matching CSV files
    const csvFiles = findCsvFiles(folderPath, csvFileName);

    if (csvFiles.length === 0) {
        console.log(`No CSV files matching "${csvFileName}" found in ${folderPath}`);
        process.exit(0);
    }

    // Merge the files
    await mergeCsvFiles(csvFiles, outputFile);
}

// Run the script
main().catch(error => {
    console.error('Fatal error:', error);
    process.exit(1);
});
