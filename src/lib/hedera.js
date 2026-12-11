'use strict';

const fs = require('node:fs');
const path = require('node:path');
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });
const { Client, AccountId, PrivateKey } = require('@hiero-ledger/sdk');

const STATE_FILE = path.resolve(__dirname, '../../hedera-state.json');
const MIRROR = process.env.MIRROR_NODE_URL || 'https://testnet.mirrornode.hedera.com';

/** Accepts the DER-encoded key from the portal, or a raw 64-hex ECDSA key. */
function parseKey(str) {
    const s = String(str).trim().replace(/^0x/, '');
    try {
        return PrivateKey.fromStringDer(s);
    } catch (e) {
        return PrivateKey.fromStringECDSA(s);
    }
}

/** The operator is the ISSUING BODY: token treasury + admin/supply/KYC/freeze keys + topic submit key. */
function operator() {
    if (!process.env.OPERATOR_ID || !process.env.OPERATOR_KEY) {
        throw new Error('Set OPERATOR_ID and OPERATOR_KEY in .env (copy .env.example)');
    }
    return { id: AccountId.fromString(process.env.OPERATOR_ID), key: parseKey(process.env.OPERATOR_KEY) };
}

function clientFor(id, key) {
    const client = Client.forTestnet();
    client.setOperator(id, key);
    return client;
}

function operatorClient() {
    const op = operator();
    return clientFor(op.id, op.key);
}

function loadState() {
    return fs.existsSync(STATE_FILE) ? JSON.parse(fs.readFileSync(STATE_FILE, 'utf8')) : { accounts: {} };
}

function saveState(state) {
    fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2));
}

function requireField(state, field, hint) {
    if (!state[field]) throw new Error(`"${field}" missing in hedera-state.json - run: ${hint}`);
    return state[field];
}

function account(state, name) {
    const a = state.accounts && state.accounts[name];
    if (!a) throw new Error(`Unknown account "${name}" - run: npm run h:accounts`);
    return { id: AccountId.fromString(a.id), key: parseKey(a.key) };
}

/**
 * Send one transaction, wait for consensus, print the evidence you need for the report:
 * transaction id, consensus timestamp, HashScan link and the submit->receipt latency.
 */
async function step(label, client, send) {
    const t0 = Date.now();
    const response = await send();
    const receipt = await response.getReceipt(client);
    const ms = Date.now() - t0;
    const record = await response.getRecord(client);
    const ts = record.consensusTimestamp.toString();
    console.log(`✔ ${label}`);
    console.log(`    status    : ${receipt.status.toString()}`);
    console.log(`    txId      : ${response.transactionId.toString()}`);
    console.log(`    consensus : ${ts}   (submit -> receipt ~ ${ms} ms)`);
    console.log(`    HashScan  : https://hashscan.io/testnet/transaction/${ts}`);
    return { response, receipt, record, ms, consensusTimestamp: ts };
}

function errStatus(err) {
    return err && err.status ? err.status.toString() : (err && err.message) || String(err);
}

async function mirrorGet(pathAndQuery) {
    const res = await fetch(`${MIRROR}${pathAndQuery}`);
    if (!res.ok) throw new Error(`Mirror node ${res.status} for ${pathAndQuery}`);
    return res.json();
}

module.exports = {
    MIRROR, parseKey, operator, clientFor, operatorClient,
    loadState, saveState, requireField, account, step, errStatus, mirrorGet,
};
