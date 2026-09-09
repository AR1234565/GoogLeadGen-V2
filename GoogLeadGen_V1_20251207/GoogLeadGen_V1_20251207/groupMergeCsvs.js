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
 * Sanitize filename to remove invalid characters
 * @param {string} text - Text to sanitize
 * @returns {string} - Safe filename
 */
function sanitizeFilename(text) {
    return text
        .replace(/[<>:"/\\|?*]/g, '_')
        .replace(/\s+/g, '_')
        .substring(0, 100); // Limit length
}

/**
 * Read all CSV files and group rows by Description column
 * @param {Array} csvFiles - Array of CSV file paths
 * @param {string} descriptionColumn - Name of the description column
 * @returns {Object} - Grouped data by description
 */
async function groupCsvFilesByDescription(csvFiles, descriptionColumn) {
    const groups = {}; // { description: { header: string, rows: [] } }
    let globalHeader = null;
    let descriptionColumnIndex = -1;

    console.log(`\nGrouping by column: "${descriptionColumn}"`);
    console.log('='.repeat(50));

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
        let localDescriptionIndex = -1;

        for await (const line of rl) {
            if (!line.trim()) continue; // Skip empty lines

            if (isFirstLine) {
                const headerFields = parseCsvLine(line);

                // Find description column index
                localDescriptionIndex = headerFields.findIndex(
                    field => field.toLowerCase().trim() === descriptionColumn.toLowerCase().trim()
                );

                if (localDescriptionIndex === -1) {
                    console.warn(`  ⚠ Warning: Column "${descriptionColumn}" not found in ${filePath}`);
                    console.warn(`  Available columns: ${headerFields.join(', ')}`);
                    break;
                }

                if (globalHeader === null) {
                    globalHeader = line;
                    descriptionColumnIndex = localDescriptionIndex;
                    console.log(`  Found column "${descriptionColumn}" at index ${descriptionColumnIndex}`);
                } else if (line !== globalHeader) {
                    console.warn(`  ⚠ Warning: Header mismatch detected`);
                }

                isFirstLine = false;
            } else {
                const fields = parseCsvLine(line);
                const description = fields[localDescriptionIndex] || 'UNKNOWN';
                const cleanDescription = description.trim() || 'EMPTY';

                // Initialize group if it doesn't exist
                if (!groups[cleanDescription]) {
                    groups[cleanDescription] = {
                        header: globalHeader,
                        rows: [],
                        count: 0
                    };
                }

                // Add row to the group
                groups[cleanDescription].rows.push(line);
                groups[cleanDescription].count++;
                fileRowCount++;
            }
        }

        console.log(`  Processed ${fileRowCount} data row(s)`);
    }

    return groups;
}

/**
 * Write grouped data to separate files
 * @param {Object} groups - Grouped data
 * @param {string} outputDir - Output directory
 */
function writeGroupedFiles(groups, outputDir) {
    // Create output directory if it doesn't exist
    if (!fs.existsSync(outputDir)) {
        fs.mkdirSync(outputDir, { recursive: true });
    }

    console.log('\n' + '='.repeat(50));
    console.log('Creating grouped files...');
    console.log('='.repeat(50));

    const groupKeys = Object.keys(groups);

    if (groupKeys.length === 0) {
        console.log('No groups found to write.');
        return;
    }

    console.log(`\nFound ${groupKeys.length} unique description(s):\n`);

    groupKeys.forEach((description, index) => {
        const group = groups[description];
        const safeFilename = sanitizeFilename(description);
        const outputFile = path.join(outputDir, `${safeFilename}.csv`);

        console.log(`${index + 1}. "${description}"`);
        console.log(`   Rows: ${group.count}`);
        console.log(`   File: ${outputFile}`);

        try {
            const outputStream = fs.createWriteStream(outputFile);

            // Write header
            outputStream.write(group.header + '\n');

            // Write all rows
            group.rows.forEach(row => {
                outputStream.write(row + '\n');
            });

            outputStream.end();
            console.log(`   ✓ Created successfully\n`);
        } catch (error) {
            console.error(`   ✗ Error writing file: ${error.message}\n`);
        }
    });

    console.log('='.repeat(50));
    console.log(`✓ Created ${groupKeys.length} grouped file(s) in ${outputDir}`);

    // Summary statistics
    const totalRows = Object.values(groups).reduce((sum, group) => sum + group.count, 0);
    console.log(`✓ Total data rows processed: ${totalRows}`);
}

/**
 * Main function
 */
async function main() {
    const args = process.argv.slice(2);

    if (args.length < 3) {
        console.log('CSV Group Merger - Group and merge CSV files by Description column');
        console.log('\nUsage:');
        console.log('  node groupMergeCsvs.js <folder_path> <csv_filename> <description_column> [output_dir]');
        console.log('\nArguments:');
        console.log('  folder_path         - Directory to search (including nested folders)');
        console.log('  csv_filename        - CSV file name to search for (supports wildcards)');
        console.log('  description_column  - Column name to group by (e.g., "Description")');
        console.log('  output_dir          - (Optional) Output directory (default: ./grouped_output)');
        console.log('\nExamples:');
        console.log('  node groupMergeCsvs.js ./data leads.csv Description');
        console.log('  node groupMergeCsvs.js ./exports "*.csv" Category ./results');
        console.log('  node groupMergeCsvs.js "C:\\Users\\Data" results.csv Description ./merged');
        console.log('\nHow it works:');
        console.log('  1. Scans folder and subfolders for matching CSV files');
        console.log('  2. Reads all files and groups rows by the Description column value');
        console.log('  3. Creates separate CSV files for each unique description');
        console.log('  4. Each output file contains all rows with that description');
        process.exit(1);
    }

    const folderPath = args[0];
    const csvFileName = args[1];
    const descriptionColumn = args[2];
    const outputDir = args[3] || './grouped_output';

    // Validate folder path
    if (!fs.existsSync(folderPath)) {
        console.error(`Error: Folder not found: ${folderPath}`);
        process.exit(1);
    }

    if (!fs.statSync(folderPath).isDirectory()) {
        console.error(`Error: Not a directory: ${folderPath}`);
        process.exit(1);
    }

    console.log('CSV Group Merger');
    console.log('='.repeat(50));
    console.log(`Searching in: ${path.resolve(folderPath)}`);
    console.log(`Looking for: ${csvFileName}`);
    console.log(`Group by column: ${descriptionColumn}`);
    console.log(`Output directory: ${path.resolve(outputDir)}`);
    console.log('\nScanning directories...\n');

    // Find all matching CSV files
    const csvFiles = findCsvFiles(folderPath, csvFileName);

    if (csvFiles.length === 0) {
        console.log(`No CSV files matching "${csvFileName}" found in ${folderPath}`);
        process.exit(0);
    }

    console.log(`Found ${csvFiles.length} CSV file(s):`);
    csvFiles.forEach((file, index) => {
        console.log(`  ${index + 1}. ${file}`);
    });

    // Group files by description
    const groups = await groupCsvFilesByDescription(csvFiles, descriptionColumn);

    // Write grouped files
    writeGroupedFiles(groups, outputDir);
}

// Run the script
main().catch(error => {
    console.error('Fatal error:', error);
    process.exit(1);
});
