'use strict';
// Association (the account accepts the token) + KYC grant (the issuing body approves the holder).
//   producer, buyer1 : associated + KYC granted
//   buyer2           : associated, KYC NOT granted   (used by the forbidden-operation test)
//   outsider         : not associated                (used by the forbidden-operation test)
const { TokenAssociateTransaction, TokenGrantKycTransaction, TokenId } = require('@hiero-ledger/sdk');
const { operatorClient, loadState, requireField, account, step } = require('../lib/hedera');

(async () => {
    const client = operatorClient();
    const state = loadState();
    const tokenId = TokenId.fromString(requireField(state, 'tokenId', 'npm run h:token'));

    for (const name of ['producer', 'buyer1', 'buyer2']) {
        const acc = account(state, name);
        const tx = await new TokenAssociateTransaction()
            .setAccountId(acc.id)
            .setTokenIds([tokenId])
            .freezeWith(client)
            .sign(acc.key); // the account owner must sign its own association
        await step(`associate ${name} (${acc.id})`, client, () => tx.execute(client));
    }
    for (const name of ['producer', 'buyer1']) {
        const acc = account(state, name);
        await step(`grant KYC to ${name} (${acc.id})`, client, () =>
            new TokenGrantKycTransaction().setAccountId(acc.id).setTokenId(tokenId).execute(client));
    }
    client.close();
})().catch((e) => { console.error('FAILED:', e.status ? e.status.toString() : e); process.exit(1); });
