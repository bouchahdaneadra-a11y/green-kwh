'use strict';
// HCS topic that receives {fabricTxId, sha256(record)} from the link script.
// Only the issuing body (submit key) can write; anyone can read it from the mirror node.
const { TopicCreateTransaction } = require('@hiero-ledger/sdk');
const { operator, operatorClient, loadState, saveState, step } = require('../lib/hedera');

(async () => {
    const client = operatorClient();
    const op = operator();
    const state = loadState();
    const { receipt } = await step('create HCS topic', client, () =>
        new TopicCreateTransaction()
            .setTopicMemo('Green kWh - Fabric anchors')
            .setSubmitKey(op.key.publicKey)
            .execute(client));
    state.topicId = receipt.topicId.toString();
    saveState(state);
    console.log(`\nTopic ID: ${state.topicId}\nhttps://hashscan.io/testnet/topic/${state.topicId}`);
    client.close();
})().catch((e) => { console.error('FAILED:', e.status ? e.status.toString() : e); process.exit(1); });
