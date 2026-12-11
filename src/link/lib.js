'use strict';
// Link between the two prototypes (runs OUTSIDE both networks):
//   after each Fabric transaction -> publish {fabricTxId, sha256(record)} to the HCS topic
//   check                         -> recompute the hash from Fabric and compare it with HCS
const crypto = require('node:crypto');
const { TopicMessageSubmitTransaction } = require('@hiero-ledger/sdk');
const { openContract } = require('./fabric');
const { operatorClient, loadState, requireField, mirrorGet } = require('../lib/hedera');

const sha256 = (text) => crypto.createHash('sha256').update(text, 'utf8').digest('hex');
const decode = (bytes) => new TextDecoder().decode(bytes);

// RegisterParticipant is not about a certificate, so it is not anchored.
const NOT_ANCHORED = new Set(['RegisterParticipant']);

async function fabricSubmit(contract, fn, args) {
    const t0 = Date.now();
    const proposal = contract.newProposal(fn, { arguments: args });
    const txId = proposal.getTransactionId();
    const transaction = await proposal.endorse();     // propose -> endorsements
    const submitted = await transaction.submit();     // -> orderer
    const status = await submitted.getStatus();       // -> validated + committed in a block
    if (!status.successful) {
        throw new Error(`Transaction ${txId} was NOT committed (validation code ${status.code})`);
    }
    return { txId, blockNumber: String(status.blockNumber), ms: Date.now() - t0 };
}

async function historyEntry(contract, certId, txId) {
    const history = JSON.parse(decode(await contract.evaluateTransaction('GetHistory', certId)));
    return history.find((h) => h.txId === txId);
}

async function hcsPublish(payload) {
    const state = loadState();
    const topicId = requireField(state, 'topicId', 'npm run h:topic');
    const client = operatorClient();
    try {
        const t0 = Date.now();
        const response = await new TopicMessageSubmitTransaction()
            .setTopicId(topicId)
            .setMessage(JSON.stringify(payload)) // must stay <= 1 KiB
            .execute(client);
        const receipt = await response.getReceipt(client);
        const record = await response.getRecord(client);
        return {
            topicId,
            sequence: receipt.topicSequenceNumber.toString(),
            consensus: record.consensusTimestamp.toString(),
            ms: Date.now() - t0,
        };
    } finally {
        client.close();
    }
}

/** Run one Fabric transaction, then anchor its hash on Hedera. */
async function submitAndAnchor(org, user, fn, args) {
    const { contract, close } = await openContract(org, user);
    try {
        const tx = await fabricSubmit(contract, fn, args);
        console.log(`✔ Fabric  ${fn}(${args.join(', ')})  as ${user}@${org}`);
        console.log(`    txId  : ${tx.txId}\n    block : ${tx.blockNumber}   (endorse+order+commit ~ ${tx.ms} ms)`);
        if (NOT_ANCHORED.has(fn)) return { tx };

        const certId = args[0];
        const entry = await historyEntry(contract, certId, tx.txId);
        if (!entry) throw new Error(`Tx ${tx.txId} not found in the history of ${certId}`);
        const digest = sha256(entry.value);
        const hcs = await hcsPublish({ app: 'green-kwh', fabricTxId: tx.txId, certId, fn, sha256: digest });
        console.log(`✔ Hedera  anchored on topic ${hcs.topicId}`);
        console.log(`    sha256    : ${digest}\n    sequence  : ${hcs.sequence}\n    consensus : ${hcs.consensus}   (~ ${hcs.ms} ms)`);
        console.log(`    HashScan  : https://hashscan.io/testnet/transaction/${hcs.consensus}\n`);
        return { tx, digest, hcs };
    } finally {
        close();
    }
}

/** Read every anchor from the mirror node and compare with what Fabric says. */
async function verifyAll({ tamper = false, org = 'org1', user = 'Admin' } = {}) {
    const state = loadState();
    const topicId = requireField(state, 'topicId', 'npm run h:topic');

    const anchors = [];
    let url = `/api/v1/topics/${topicId}/messages?limit=100&order=asc`;
    while (url) {
        const page = await mirrorGet(url);
        for (const m of page.messages || []) {
            let body;
            try { body = JSON.parse(Buffer.from(m.message, 'base64').toString('utf8')); } catch (e) { continue; }
            if (body.app === 'green-kwh') {
                anchors.push({ ...body, sequence: m.sequence_number, consensus: m.consensus_timestamp });
            }
        }
        url = page.links && page.links.next ? page.links.next : null;
    }
    if (anchors.length === 0) {
        console.log('No anchors on the topic yet (the mirror node needs ~5 s after publishing).');
        return { ok: 0, bad: 0 };
    }

    const { contract, close } = await openContract(org, user);
    let ok = 0;
    let bad = 0;
    try {
        console.log(`Checking ${anchors.length} anchors from topic ${topicId}${tamper ? '   [SIMULATED TAMPERING of the first record]' : ''}\n`);
        for (const [i, a] of anchors.entries()) {
            const entry = await historyEntry(contract, a.certId, a.fabricTxId);
            if (!entry) { bad++; console.log(`✘ #${a.sequence} ${a.fn} ${a.certId}: tx not found on Fabric`); continue; }
            let record = entry.value;
            if (tamper && i === 0) record = record.replace(/\d/, (d) => String((Number(d) + 1) % 10)); // change ONE digit
            const recomputed = sha256(record);
            const match = recomputed === a.sha256;
            match ? ok++ : bad++;
            console.log(`${match ? '✔ MATCH   ' : '✘ MISMATCH'} #${a.sequence}  ${a.fn.padEnd(20)} ${a.certId}  tx ${a.fabricTxId.slice(0, 12)}…`);
            if (!match) console.log(`      on HCS : ${a.sha256}\n      Fabric : ${recomputed}`);
        }
    } finally {
        close();
    }
    console.log(`\n${ok} match, ${bad} mismatch`);
    return { ok, bad };
}

module.exports = { submitAndAnchor, verifyAll, sha256 };
