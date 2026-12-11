'use strict';
// One-command demo of the whole link: full certificate lifecycle on Fabric, every transaction
// anchored on Hedera HCS, then the check, then the double-claim attempt.
const { submitAndAnchor, verifyAll, sha256 } = require('./lib');
const { describeError } = require('./fabric');

const PRODUCER = 'Admin@org1.example.com';
const BUYER = 'User1@org1.example.com';

(async () => {
    const id = `CERT-${Date.now()}`;
    const meterHash = sha256('hourly meter readings, solar farm A, November 2026'); // stands for the verified meter file

    console.log('--- 0. the issuing body (Org2) registers the participants (KYC-like) ---');
    await submitAndAnchor('org2', 'Admin', 'RegisterParticipant', [PRODUCER, 'PRODUCER']);
    await submitAndAnchor('org2', 'Admin', 'RegisterParticipant', [BUYER, 'BUYER']);

    console.log('--- 1. ISSUE (Org2) ---');
    await submitAndAnchor('org2', 'Admin', 'IssueCertificate',
        [id, PRODUCER, '2026-11-01T00:00:00Z', '2026-11-30T23:59:59Z', '1000', meterHash]);
    console.log('--- 2. LIST (owner = producer) ---');
    await submitAndAnchor('org1', 'Admin', 'ListCertificate', [id]);
    console.log('--- 3. TRANSFER to the registered buyer ---');
    await submitAndAnchor('org1', 'Admin', 'TransferCertificate', [id, BUYER]);
    console.log('--- 4. RETIRE (owner = buyer) - burns the kWh ---');
    await submitAndAnchor('org1', 'User1', 'RetireCertificate', [id, 'ACME Industries - 2026 renewable claim']);

    console.log('--- 5. CHECK: Fabric records vs Hedera anchors (the mirror node needs a few seconds) ---');
    await new Promise((r) => setTimeout(r, 6000));
    await verifyAll();

    console.log('\n--- 6. DOUBLE CLAIM: the buyer tries to retire the same certificate again ---');
    try {
        await submitAndAnchor('org1', 'User1', 'RetireCertificate', [id, 'second claim']);
        console.log('UNEXPECTED: second claim accepted!');
    } catch (e) {
        console.log(`✘ REFUSED by Fabric (expected):\n    ${describeError(e)}`);
    }
})().catch((e) => { console.error('Demo failed:', describeError(e)); process.exit(1); });
