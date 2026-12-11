'use strict';
// Usage: node src/link/link.js <org1|org2> <Admin|User1> <FunctionName> [args...]
//   e.g. node src/link/link.js org1 Admin ListCertificate CERT-001
const { submitAndAnchor } = require('./lib');
const { describeError } = require('./fabric');

const [org, user, fn, ...args] = process.argv.slice(2);
if (!org || !user || !fn) {
    console.error('Usage: node src/link/link.js <org1|org2> <Admin|User1> <Function> [args...]');
    process.exit(2);
}
submitAndAnchor(org, user, fn, args).catch((e) => {
    console.error(`✘ REFUSED by Fabric:\n    ${describeError(e)}`);
    process.exit(1);
});
