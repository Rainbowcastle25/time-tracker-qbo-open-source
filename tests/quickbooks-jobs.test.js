const assert = require('node:assert');
const test = require('node:test');

const quickbooksJobs = require('../quickbooks-jobs');

test('public release starts with no bundled customer or job data', () => {
  assert.deepEqual(quickbooksJobs, []);
});
