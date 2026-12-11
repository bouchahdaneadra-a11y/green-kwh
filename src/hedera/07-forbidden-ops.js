'use strict';
// Required observation (track B): operations the network must refuse.
// Hedera enforces these natively in the Token Service - no smart contract involved.
const { TokenMintTransaction, TransferTransaction, TokenId } = require('@hiero-ledger/sdk');
const { clientFor, loadState, requireField, account, errStatus } = require('../lib/hedera');

async function attempt(label, client, build) {
    try {
        const response = await build().execute(client);
        const receipt = await response.getReceipt(client);
        return { label, result: `UNEXPECTEDLY ACCEPTED (${receipt.status.toString()})` };
    } catch (e) {
        return { label, result: `REFUSED -> ${errStatus(e)}` };
    }
}

(async () => {
    const state = loadState();
    const tid = TokenId.fromString(requireField(state, 'tokenId', 'npm run h:token'));
    const producer = account(state, 'producer');
    const buyer1 = account(state, 'buyer1');
    const buyer2 = account(state, 'buyer2');
    const outsider = account(state, 'outsider');
    const rows = [];

    // 1. transfer by a non-owner: buyer2 signs a transfer that debits the producer's account
    const asBuyer2 = clientFor(buyer2.id, buyer2.key);
    rows.push(await attempt('1. transfer by a NON-OWNER (buyer2 moves producer\'s kWh)', asBuyer2, () =>
        new TransferTransaction().addTokenTransfer(tid, producer.id, -10).addTokenTransfer(tid, buyer2.id, 10)));

    // 2. transfer to an account that is associated but has NO KYC
    const asProducer = clientFor(producer.id, producer.key);
    rows.push(await attempt('2. transfer to an account WITHOUT KYC (buyer2)', asProducer, () =>
        new TransferTransaction().addTokenTransfer(tid, producer.id, -10).addTokenTransfer(tid, buyer2.id, 10)));

    // 3. transfer to an account that is NOT ASSOCIATED to the token
    rows.push(await attempt('3. transfer to a NON-ASSOCIATED account (outsider)', asProducer, () =>
        new TransferTransaction().addTokenTransfer(tid, producer.id, -10).addTokenTransfer(tid, outsider.id, 10)));

    // 4. (optional) mint without the supply key
    const asBuyer1 = clientFor(buyer1.id, buyer1.key);
    rows.push(await attempt('4. MINT without the supply key (buyer1 tries)', asBuyer1, () =>
        new TokenMintTransaction().setTokenId(tid).setAmount(1000)));

    console.log('\n=== Hedera: forbidden operations ===');
    for (const r of rows) console.log(`${r.label}\n     ${r.result}\n`);
    process.exit(0);
})().catch((e) => { console.error('FAILED:', e.status ? e.status.toString() : e); process.exit(1); });
