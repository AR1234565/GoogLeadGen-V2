# Email Validation Script (Standalone)

> **⚠️ NOTE**: This documentation is for the standalone `validateEmails.js` script. 
> The main pipeline (`pipeline.js` / `enrich.js`) now includes **integrated real-time validation** automatically. 
> Use this script only if you need to re-validate old CSV files or process data from other sources.

# Email Validation Script

## Overview
This script validates and selects the best email address from multiple emails per company using **100% FREE** methods (no paid APIs).

## Features

### ✅ Pattern-Based Filtering
- **Generic Email Detection**: Filters out `info@`, `contact@`, `support@`, etc.
- **Personal Email Detection**: Prioritizes `firstname.lastname@` patterns
- **Role-Based Detection**: Identifies CEO, CTO, Marketing Director emails

### ✅ DNS Validation
- Verifies domain has valid MX records (mail servers)
- Ensures emails are deliverable

### ✅ Intelligent Scoring (0-100)
- **High (70-100)**: Likely decision-maker (CEO, CTO, personal emails)
- **Medium (40-69)**: May be right person
- **Low (0-39)**: Generic/group email

### ✅ Configurable Target Roles
Choose which roles to prioritize:
- CEO
- CTO
- Marketing Director
- Custom roles

## Installation

```bash
npm install csv-parser csv-writer
```

## Usage

### Basic Usage
```bash
node validateEmails.js
```

### Configuration
Edit the script to change target roles:
```javascript
const TARGET_ROLES = ['ceo', 'cto', 'marketing']; // Customize here
```

## Input Format
- **File**: `merged_output.csv`
- **Email Column**: `Email Address`
- **Format**: Multiple emails separated by semicolons (`;`)

Example:
```
info@company.com; john.doe@company.com; ceo@company.com
```

## Output Format
- **File**: `validated_emails.csv`
- **New Columns**:
  - `All Emails`: All emails found
  - `Selected Email`: Best email chosen
  - `Confidence Score`: 0-100 score
  - `Detected Role`: CEO, CTO, Marketing, etc.
  - `Contact Name`: Extracted name
  - `Domain Valid`: Yes/No (DNS check)

## Scoring Algorithm

### Bonuses (+)
- ✅ Matches target role (CEO, CTO, etc.): **+50 points**
- ✅ Personal pattern (firstname.lastname@): **+30 points**
- ✅ Has name structure: **+25 points**
- ✅ Short local part (<10 chars): **+10 points**

### Penalties (-)
- ❌ Generic email (info@, contact@): **-40 points**
- ❌ Very long local part (>20 chars): **-15 points**
- ❌ Contains numbers: **-10 points**

## Example Output

```
📊 SUMMARY:
─────────────────────────────────────
Total Companies:        946
With Emails:            850 (90%)
Without Emails:         96 (10%)

Confidence Distribution:
  High (70-100):        320 (38%)
  Medium (40-69):       410 (48%)
  Low (0-39):           120 (14%)
─────────────────────────────────────
```

## How It Works

1. **Parse CSV**: Reads all companies and their emails
2. **Split Emails**: Separates multiple emails per company
3. **Score Each Email**: Applies scoring algorithm
4. **DNS Validation**: Checks domain validity
5. **Select Best**: Chooses highest-scoring email
6. **Extract Metadata**: Gets name and role
7. **Save Results**: Writes to new CSV

## Email Pattern Detection

### Generic Patterns (Avoid)
- `info@`, `contact@`, `hello@`, `support@`
- `sales@`, `admin@`, `office@`, `team@`
- `enquiries@`, `general@`, `help@`, `service@`

### Personal Patterns (Prefer)
- `john.smith@company.com`
- `j.smith@company.com`
- `john_smith@company.com`
- `john@company.com` (small businesses)

### Role Patterns (Target)
- **CEO**: `ceo@`, `founder@`, `owner@`, `president@`
- **CTO**: `cto@`, `tech.director@`, `vp.tech@`
- **Marketing**: `cmo@`, `marketing@`, `marketing.director@`

## Zero-Cost Validation Methods

### 1. Pattern Matching (Free)
- Regex-based email analysis
- No external API calls

### 2. DNS/MX Validation (Free)
- Built-in Node.js DNS module
- Verifies mail server existence

### 3. Heuristic Scoring (Free)
- Algorithm-based ranking
- No machine learning required

## Tips for Best Results

### For High-Quality Leads:
1. **Filter by confidence**: Use emails with score ≥ 70
2. **Verify domain**: Only use emails with `Domain Valid = Yes`
3. **Check role**: Prioritize detected roles matching your target

### For Maximum Coverage:
1. **Include medium confidence**: Use emails with score ≥ 40
2. **Manual review**: Check medium-confidence emails manually
3. **Segment lists**: Separate by confidence for different campaigns

## Customization

### Add New Roles
```javascript
const ROLE_PATTERNS = {
  // ... existing roles
  sales: [
    /^sales.?director@/i,
    /^vp.?sales@/i,
    /^head.?sales@/i,
  ],
};
```

### Adjust Scoring
```javascript
function scoreEmail(email, targetRoles) {
  let score = 50; // Change starting score
  
  // Adjust bonuses/penalties
  if (isGeneric(email)) {
    score -= 50; // Increase penalty
  }
  // ... more adjustments
}
```

## Limitations

### Cannot Detect:
- ❌ Catch-all domains (without paid API)
- ❌ Real person verification (without paid API)
- ❌ Job title enrichment (without paid API)
- ❌ LinkedIn cross-reference (without scraping)

### Can Detect:
- ✅ Generic vs. personal emails
- ✅ Role-based emails
- ✅ Domain validity
- ✅ Email patterns

## Troubleshooting

### Issue: Low confidence scores
**Solution**: Your data may have mostly generic emails. Consider:
- Scraping more specific contact pages
- Using LinkedIn for email patterns
- Manual research for high-value leads

### Issue: DNS validation fails
**Solution**: 
- Check internet connection
- Some domains may block DNS queries
- Retry failed validations

### Issue: No emails selected
**Solution**:
- Check CSV format (semicolon-separated)
- Verify `Email Address` column exists
- Ensure emails are valid format

## Integration with Pipeline

### Current Pipeline:
```bash
# 1. Scrape Google Maps
node index.js

# 2. Extract emails
node enrich.js

# 3. Validate emails (NEW!)
node validateEmails.js
```

### Automated Pipeline:
Add to `pipeline.js`:
```javascript
// After email extraction
await runScript('validateEmails.js');
```

## Performance

- **Speed**: ~100-200 companies/minute
- **DNS Queries**: Async, non-blocking
- **Memory**: Low footprint
- **Scalability**: Handles 1000+ companies easily

## Future Enhancements (Free)

1. **WHOIS Lookup**: Get domain registration info
2. **Email Permutation**: Generate likely emails from names
3. **Social Media Scraping**: Find emails from LinkedIn/Twitter
4. **Bounce Detection**: Test email deliverability (carefully)

## License
Free to use for lead generation purposes.

## Support
For issues or questions, check the code comments or modify the script as needed.
