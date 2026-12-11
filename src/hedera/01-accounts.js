'use strict';
// Creates the test accounts used by the demo (ECDSA keys, saved in hedera-state.json).
//   producer : solar farm            buyer1   : registered buyer (will get KYC)
//   buyer2   : associated, NO KYC    outsider : never associated to the token
const { AccountCreateTransaction, PrivateKey, Hbar } = require('@hiero-ledger/sdk');
const { operator, operatorClient, loadState, saveState, step } = require('../lib/hedera');

(async () => {
    const client = operatorClient();
    const op = operator();
    const state = loadState();
    state.operatorId = op.id.toString(); // issuing body = treasury
    state.accounts = {};

    const plan = { producer: 2, buyer1: 2, buyer2: 2, outsider: 1 }; // initial HBAR balance
    for (const [name, hbar] of Object.entries(plan)) {
        const key = PrivateKey.generateECDSA();
        const tx = new AccountCreateTransaction();
        (tx.setKeyWithoutAlias ? tx.setKeyWithoutAlias(key.publicKey) : tx.setKey(key.publicKey));
        tx.setInitialBalance(new Hbar(hbar));
        const { receipt } = await step(`create account "${name}"`, client, () => tx.execute(client));
        state.accounts[name] = { id: receipt.accountId.toString(), key: key.toStringDer() };
        console.log(`    accountId : ${receipt.accountId.toString()}\n`);
    }
    saveState(state);
    console.log('Saved to hedera-state.json (do NOT commit it: it holds test private keys).');
    client.close();
})().catch((e) => { console.error('FAILED:', e.status ? e.status.toString() : e); process.exit(1); });
