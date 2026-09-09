# How to Run the Batch Script

This guide explains how to easily run the Google Lead Generation Batch Runner using the provided Windows batch file.

## Prerequisites
- **Node.js** must be installed on your computer.

## Instructions

1. **Locate the File**:
   Find the file named `run_batch.bat` in your project folder:
   `f:\GoogleAnitgravity\GoogLeadGen\run_batch.bat`

2. **Run it**:
   Simply **double-click** the `run_batch.bat` file.

3. **Interact**:
   - A black command window will open.
   - Follow the on-screen prompts (e.g., enter max results per keyword).
   - The script will process your keywords.

4. **Completion**:
   - Once finished, the window will show "Script finished." and wait for you to press any key before closing.

## Input Requirements

The script reads from `keywords.txt` in the same folder.
- **Format**: One keyword per line.
- **Example**:
  ```text
  Marketing agency in Berlin
  Software house in Munich
  Real estate agents in Hamburg
  ```
- **Note**: Lines starting with `#` are ignored (useful for comments).

## Output Location

All results are saved in the `batch_result` folder.
- A new subfolder is created for each run (e.g., `Marketing_Germany_2025-12-07...`).
- Inside this folder, you will find:
  - Individual result folders for each keyword.
  - **Merged CSV files** (e.g., `merged_leads.csv`) combining all results from this batch run.

## Troubleshooting
- If the window closes immediately or says "node is not recognized", verify that you have installed Node.js.
