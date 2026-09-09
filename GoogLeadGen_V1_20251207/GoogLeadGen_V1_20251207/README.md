# Google Lead Generation Toolkit

A comprehensive toolkit for scraping Google Maps business data, extracting reviews, enriching leads with email addresses, and managing CSV data files.

---

## 📋 Table of Contents

- [Core Scripts](#core-scripts)
- [CSV Utility Scripts](#csv-utility-scripts)
- [Quick Start Guide](#quick-start-guide)
- [Workflows](#workflows)
- [Output Structure](#output-structure)
- [Tips & Best Practices](#tips--best-practices)

---

## 🚀 Core Scripts

### 1. **pipeline.js** - Main Lead Generation Pipeline

**Purpose**: Complete end-to-end pipeline for scraping Google Maps business data and enriching with emails.

**What it does**:
- Scrapes Google Maps for businesses based on keyword
- Extracts business details (name, address, phone, website, rating, reviews)
- Automatically enriches leads with email addresses from websites
- Organizes output into categorized CSV files

**Usage**:
```bash
node pipeline.js
```

**Interactive Prompts**:
1. Enter search keyword (e.g., "Luxury furniture london")
2. Enter max results to scrape (default: 100)

**Output** (in `results_[timestamp]_[keyword]/` folder):
- `leads.csv` - All scraped business data
- `emails_found.csv` - Leads with emails found
- `emails_not_found.csv` - Leads without emails
- `no_website.csv` - Leads with no website listed

---

### 2. **batch_runner.js** - Batch Processing Multiple Keywords

**Purpose**: Automatically run the pipeline for multiple keywords from a file.

**What it does**:
- Reads keywords from `keywords.txt`
- Runs pipeline for each keyword sequentially
- Tracks progress in `progress.log`
- Resumes from where it left off if interrupted

**Setup**:
1. Create/edit `keywords.txt` with one keyword per line:
   ```
   Furniture in New York
   Pizza in Chicago
   Marketing Agency in London
   # This is a comment (lines starting with # are ignored)
   ```

2. Run the batch processor:
   ```bash
   node batch_runner.js
   ```

3. Enter max results per keyword when prompted

**Features**:
- ✅ Progress tracking - won't re-process completed keywords
- ✅ Error handling - stops on errors for manual intervention
- ✅ Automatic delays between runs to avoid rate limiting

---

### 3. **scrapeReviews.js** - Google Maps Review Scraper

**Purpose**: Extract detailed reviews from Google Maps businesses.

**What it does**:
- Searches Google Maps for businesses
- Extracts business details (name, website, phone, address)
- Scrapes reviews (user, rating, text, date) for each business
- Saves data in JSON format

**Usage**:
```bash
node scrapeReviews.js
```

**Interactive Prompts**:
1. Enter search keyword (e.g., "Pizza in Soho")
2. Enter max businesses to process (default: 5)
3. Enter max reviews per business (default: 10)

**Output**:
- `reviews_[keyword].json` - JSON file with business and review data

**Output Structure**:
```json
[
  {
    "businessName": "Joe's Pizza",
    "website": "https://joespizza.com",
    "phone": "+1234567890",
    "address": "123 Main St, New York, NY",
    "reviews": [
      {
        "user": "John Doe",
        "rating": "5",
        "text": "Amazing pizza!",
        "date": "2 weeks ago"
      }
    ]
  }
]
```

---

### 4. **enrich.js** - Email Enrichment & Validation Tool

**Purpose**: Enrich leads with emails, validate them in real-time, and intelligently classify data.

**What it does**:
- Visits websites to extract emails (Smart Scan: checks sub-pages if needed)
- **Validates emails** instantly (filters generic/placeholder emails)
- **Classifies phone numbers** (detects Mobile vs Landline)
- **Extracts names** from personal email addresses
- Organizes results into exclusive lists (no duplicates)

**Usage**:
```bash
node enrich.js
```

**Interactive Prompt**:
- Enter input CSV filename (e.g., `leads_Furniture_in_New_York.csv`)

**Output Files**:
- `emails_found.csv` - **High Quality Leads** (Valid emails ONLY, Mobile numbers, Names)
- `invalid_emails.csv` - **Rejected Leads** (Only generic/blocked emails found)
- `emails_not_found.csv` - Leads where no email was found
- `no_website.csv` - Leads without a website

**Key Features**:
- ✅ **Exclusive Lists**: A company appears in ONLY ONE list (Valid > Invalid > Not Found)
- ✅ **Smart Phone Parsing**: Auto-detects mobile numbers and formats with `+` prefix
- ✅ **Name Extraction**: Pulls First/Last name from emails like `john.smith@company.com`
- ✅ **Real-time Validation**: Filters `info@`, `example@`, `wix@` automatically

**Note**: This is automatically called by `pipeline.js`, but can be run standalone.

---

## 📊 CSV Utility Scripts

### 5. **mergeCsvs.js** - Merge Multiple CSV Files

**Purpose**: Combine multiple CSV files with the same structure into one file.

**What it does**:
- Recursively searches folders for CSV files matching a pattern
- Merges all files into one
- Writes header only once (no duplicates)
- Validates headers across files

**Usage**:
```bash
node mergeCsvs.js <folder_path> <csv_filename> [output_file]
```

**Examples**:
```bash
# Merge all leads.csv files in current directory
node mergeCsvs.js . leads.csv merged_leads.csv

# Merge all CSV files using wildcard
node mergeCsvs.js ./Data "*.csv" all_data.csv

# Merge specific files from a folder
node mergeCsvs.js "C:\Users\Data" results.csv merged_results.csv
```

**Features**:
- ✅ Recursive folder scanning
- ✅ Wildcard pattern matching (e.g., `*.csv`)
- ✅ Header validation with warnings
- ✅ Proper CSV parsing (handles quoted fields)
- ✅ Progress tracking and statistics

---

### 6. **groupMergeCsvs.js** - Group and Merge by Column Value

**Purpose**: Create separate merged CSV files grouped by a specific column value.

**What it does**:
- Scans folders for CSV files
- Groups rows by a column value (e.g., "Description")
- Creates one merged CSV file per unique column value
- Maintains proper column alignment

**Usage**:
```bash
node groupMergeCsvs.js <folder_path> <csv_filename> <column_name> [output_dir]
```

**Examples**:
```bash
# Group by Description column
node groupMergeCsvs.js ./Data leads.csv Description

# Group by Category with custom output folder
node groupMergeCsvs.js ./exports "*.csv" Category ./grouped_results

# Group marketing data by Location
node groupMergeCsvs.js ./MarketingAgency leads.csv Location ./by_location
```

**Output Example**:
If your CSV has these Description values:
- "Furniture Store"
- "Electronics Shop"
- "Furniture Store"

Output files created in `grouped_output/`:
- `Furniture_Store.csv` (2 rows merged)
- `Electronics_Shop.csv` (1 row)

**Features**:
- ✅ Automatic column detection
- ✅ Safe filename generation
- ✅ Detailed grouping statistics
- ✅ Works with any column name

---

## 🎯 Quick Start Guide

### First Time Setup

1. **Install Dependencies**:
   ```bash
   npm install
   ```

2. **Single Keyword Scrape**:
   ```bash
   node pipeline.js
   ```
   - Enter your keyword
   - Wait for scraping and enrichment to complete
   - Check the `results_[timestamp]_[keyword]/` folder

3. **Multiple Keywords (Batch)**:
   ```bash
   # Create keywords.txt with your keywords (one per line)
   node batch_runner.js
   ```

4. **Merge Results**:
   ```bash
   # Merge all leads.csv files from result folders
   node mergeCsvs.js . leads.csv all_leads.csv
   
   # Or group by a specific column
   node groupMergeCsvs.js . leads.csv Description ./grouped
   ```

---

## 📁 Workflows

### Workflow 1: Single Keyword Lead Generation
```
1. Run: node pipeline.js
2. Enter keyword: "Furniture in London"
3. Enter max results: 100
4. Wait for completion
5. Check results in: results_[timestamp]_furniture_in_london/
   - leads.csv (all leads)
   - emails_found.csv (with emails)
   - emails_not_found.csv (no emails)
   - no_website.csv (no website)
```

### Workflow 2: Batch Processing Multiple Keywords
```
1. Edit keywords.txt:
   Furniture in New York
   Furniture in London
   Furniture in Paris

2. Run: node batch_runner.js
3. Enter max results per keyword: 100
4. Script processes all keywords automatically
5. Each keyword gets its own results folder
6. Progress tracked in progress.log
```

### Workflow 3: Review Scraping
```
1. Run: node scrapeReviews.js
2. Enter keyword: "Pizza in Soho"
3. Enter max businesses: 10
4. Enter max reviews per business: 20
5. Check output: reviews_Pizza_in_Soho.json
```

### Workflow 4: Merging Multiple Result Folders
```
1. After batch processing, you have multiple result folders
2. Merge all leads files:
   node mergeCsvs.js . leads.csv master_leads.csv

3. Or group by description:
   node groupMergeCsvs.js . leads.csv Description ./grouped_by_type
```

### Workflow 5: Standalone Email Enrichment
```
1. You have an existing CSV file with business data
2. Run: node enrich.js
3. Enter filename: my_leads.csv
4. Script visits websites and extracts emails
5. Check outputs:
   - emails_found.csv
   - emails_not_found.csv
   - no_website.csv
```

---

## 📂 Output Structure

### Pipeline Output (per keyword)
```
results_[timestamp]_[keyword]/
├── leads.csv                  # All scraped businesses
├── emails_found.csv           # High quality leads (Valid emails only)
├── invalid_emails.csv         # Rejected leads (Generic/Blocked emails)
├── emails_not_found.csv       # Businesses without emails
└── no_website.csv             # Businesses with no website
```

### CSV Columns (Enriched)
- **Note** - Original search keyword
- **Company Name** - Business name
- **Website Address** - Website URL
- **Mobile Number** - Detected mobile number (with + prefix)
- **Phone Number** - Landline or general number
- **Contact Email** - Valid personal/direct emails ONLY
- **All Email Addresses** - All emails found (including generic)
- **First Name** - Extracted from email
- **Last Name** - Extracted from email
- **Google Map Link** - Direct link to business
- **Business Type** - Category from Google Maps
- **Rejection Reason** - Why email was rejected (in invalid_emails.csv)

### Review Output (JSON)
```
reviews_[keyword].json
```
Contains array of businesses with nested reviews.

---

## 💡 Tips & Best Practices

### General Tips
- **Start Small**: Test with 10-20 results before running large batches
- **Use Descriptive Keywords**: "Luxury furniture in Manhattan" is better than just "furniture"
- **Monitor Progress**: Check `progress.log` during batch runs
- **Backup Data**: Keep copies of important CSV files before merging

### Batch Processing
- **Use Comments**: Add `#` before keywords you want to skip temporarily
- **Resume Support**: If batch_runner stops, just run it again - it will skip completed keywords
- **Delays**: Script adds 2-second delays between keywords to avoid rate limiting

### CSV Merging
- **Check Headers First**: Make sure all CSV files have the same column structure
- **Use Wildcards**: `"*.csv"` to merge all CSV files in a folder
- **Group Strategically**: Use `groupMergeCsvs.js` when you need to organize by category/location

### Email Enrichment
- **Website Quality**: Better websites = higher email discovery rate
- **Manual Review**: Check `emails_not_found.csv` - some may need manual lookup
- **Privacy**: Respect privacy laws when using scraped emails

### Performance
- **Limit Results**: Use reasonable limits (50-200) per keyword
- **Close Browsers**: Scripts automatically close browsers, but check Task Manager if issues occur
- **Disk Space**: Large batch runs can generate many folders - monitor disk space

---

## 🛠️ Troubleshooting

### Script Won't Start
- Check Node.js is installed: `node --version`
- Install dependencies: `npm install`

### No Results Found
- Verify keyword is valid on Google Maps
- Try a more specific location
- Check internet connection

### Email Enrichment Slow
- Normal - each website visit takes 5-10 seconds
- Consider running overnight for large datasets

### CSV Merge Issues
- Ensure all files have matching headers
- Check for special characters in filenames
- Use quotes around paths with spaces

---

## 📞 Script Reference Summary

| Script | Purpose | Input | Output |
|--------|---------|-------|--------|
| `pipeline.js` | Full lead generation pipeline | Keyword, max results | CSV files in results folder |
| `batch_runner.js` | Process multiple keywords | keywords.txt file | Multiple results folders |
| `scrapeReviews.js` | Extract Google reviews | Keyword, limits | JSON file with reviews |
| `enrich.js` | Add emails to existing CSV | CSV filename | 3 categorized CSV files |
| `mergeCsvs.js` | Combine multiple CSVs | Folder, pattern, output | Single merged CSV |
| `groupMergeCsvs.js` | Group CSVs by column | Folder, pattern, column | Multiple grouped CSVs |

---

## 📝 File Locations

- **Keywords**: `keywords.txt` (for batch processing)
- **Progress**: `progress.log` (tracks completed keywords)
- **Results**: `results_[timestamp]_[keyword]/` folders
- **Merged Output**: `merged_output.csv` (default)
- **Grouped Output**: `grouped_output/` folder (default)

---

## 🎓 Example Use Cases

### Use Case 1: Lead Generation for Sales Team
```bash
# 1. Create keyword list for target markets
echo "Furniture stores in New York" > keywords.txt
echo "Furniture stores in Los Angeles" >> keywords.txt

# 2. Run batch processor
node batch_runner.js

# 3. Merge all results
node mergeCsvs.js . leads.csv sales_leads_master.csv

# 4. Share sales_leads_master.csv with team
```

### Use Case 2: Market Research by Category
```bash
# 1. Scrape multiple business types
node pipeline.js
# Enter: "Restaurants in Chicago"

node pipeline.js
# Enter: "Cafes in Chicago"

# 2. Group by business type
node groupMergeCsvs.js . leads.csv Description ./chicago_businesses

# 3. Analyze each category separately
```

### Use Case 3: Review Analysis
```bash
# 1. Scrape reviews for competitor analysis
node scrapeReviews.js
# Enter: "Coffee shops in Seattle"
# Max businesses: 50
# Max reviews: 100

# 2. Analyze reviews_Coffee_shops_in_Seattle.json
# Look for common themes, complaints, praise
```

---

**Happy Lead Generating! 🚀**

For issues or questions, check the script output messages - they provide detailed progress and error information.
