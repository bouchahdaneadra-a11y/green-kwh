'use strict';
// Connects to the Fabric test-network through the Fabric Gateway (same approach as
// fabric-samples/asset-transfer-basic/application-gateway-*).
const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });
const grpc = require('@grpc/grpc-js');
const { connect, hash, signers } = require('@hyperledger/fabric-gateway');

const CHANNEL = process.env.FABRIC_CHANNEL || 'mychannel';
const CHAINCODE = process.env.FABRIC_CC_NAME || 'greenkwh';

const ORGS = {
    org1: { mspId: 'Org1MSP', domain: 'org1.example.com', peer: 'peer0.org1.example.com', endpoint: 'localhost:7051' },
    org2: { mspId: 'Org2MSP', domain: 'org2.example.com', peer: 'peer0.org2.example.com', endpoint: 'localhost:9051' },
};

async function firstFile(dir) {
    const files = await fs.readdir(dir);
    if (files.length === 0) throw new Error(`No file in ${dir}`);
    return path.join(dir, files[0]);
}

/** org: "org1" | "org2"   user: "Admin" | "User1" */
async function openContract(org, user = 'Admin') {
    const o = ORGS[org];
    if (!o) throw new Error(`Unknown org "${org}" (use org1 or org2)`);
    if (!process.env.TEST_NETWORK_PATH) throw new Error('Set TEST_NETWORK_PATH in .env');

    const base = path.join(process.env.TEST_NETWORK_PATH, 'organizations', 'peerOrganizations', o.domain);
    const tlsRootCert = await fs.readFile(path.join(base, 'peers', o.peer, 'tls', 'ca.crt'));
    const mspDir = path.join(base, 'users', `${user}@${o.domain}`, 'msp');
    const certPem = await fs.readFile(await firstFile(path.join(mspDir, 'signcerts')));
    const keyPem = await fs.readFile(await firstFile(path.join(mspDir, 'keystore')));

    const client = new grpc.Client(o.endpoint, grpc.credentials.createSsl(tlsRootCert), {
        'grpc.ssl_target_name_override': o.peer,
    });
    const gateway = connect({
        client,
        identity: { mspId: o.mspId, credentials: certPem },
        signer: signers.newPrivateKeySigner(crypto.createPrivateKey(keyPem)),
        hash: hash.sha256,
        evaluateOptions: () => ({ deadline: Date.now() + 5000 }),
        endorseOptions: () => ({ deadline: Date.now() + 15000 }),
        submitOptions: () => ({ deadline: Date.now() + 5000 }),
        commitStatusOptions: () => ({ deadline: Date.now() + 60000 }),
    });
    const contract = gateway.getNetwork(CHANNEL).getContract(CHAINCODE);
    return { contract, close: () => { gateway.close(); client.close(); } };
}

/** Readable message for gateway errors (shows the chaincode error from each peer). */
function describeError(err) {
    if (err && Array.isArray(err.details) && err.details.length > 0) {
        return err.details.map((d) => `${d.mspId || d.address}: ${d.message}`).join('\n    ');
    }
    return (err && err.message) || String(err);
}

module.exports = { openContract, describeError, ORGS };
