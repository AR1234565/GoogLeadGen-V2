const createCsvWriter = require('csv-writer').createObjectCsvWriter;
const path = require('path');

/**
 * Initializes the CSV writer.
 * @param {string} filename 
 */
function initCsvWriter(filename = 'leads.csv') {
    return createCsvWriter({
        path: path.resolve(process.cwd(), filename),
        header: [
            { id: 'businessType', title: 'Business Type' },
            { id: 'name', title: 'Business Name' },
            { id: 'address', title: 'Address' },
            { id: 'city', title: 'City' },
            { id: 'country', title: 'Country' },
            { id: 'phone', title: 'Phone Number' },
            { id: 'website', title: 'Website' },
            { id: 'mobile', title: 'Mobile Number' },
            { id: 'email', title: 'Email Address' },
            { id: 'owner', title: 'Owner Name' },
            { id: 'mapLink', title: 'Map Link' },
            { id: 'rating', title: 'Rating' },
            { id: 'reviews', title: 'Review Count' },
            { id: 'description', title: 'Description' },
            { id: 'extras', title: 'Other Info' }
        ],
        append: false // Overwrite for new search, or true if we want to append
    });
}

module.exports = { initCsvWriter };
