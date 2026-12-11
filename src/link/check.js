'use strict';
// Usage: node src/link/check.js [--tamper]
// --tamper changes one digit of the first record before hashing, to show that the check fails.
const { verifyAll } = require('./lib');
const { describeError } = require('./fabric');

const tamper = process.argv.includes('--tamper');
verifyAll({ tamper })
    .then(({ bad }) => process.exit(tamper ? (bad > 0 ? 0 : 1) : (bad > 0 ? 1 : 0)))
    .catch((e) => { console.error('Check failed:', describeError(e)); process.exit(1); });
