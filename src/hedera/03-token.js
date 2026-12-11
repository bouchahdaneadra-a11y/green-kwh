'use strict';
// Fungible HTS token: 1 unit = 1 kWh (0 decimals).
// Treasury + supply key + KYC key + freeze key + admin key = the issuing body (operator).
const { TokenCreateTransaction, TokenType, TokenSupplyType } = require('@hiero-ledger/sdk');
const { operator, operatorClient, loadState, saveState, step } = require('../lib/hedera');

(async () => {
    const client = operatorClient();
    const op = operator();
    const state = loadState();
    const pub = op.key.publicKey;

    const { receipt } = await step('create token GKWH', client, () =>
        new TokenCreateTransaction()
            .setTokenName('Green kWh')
            .setTokenSymbol('GKWH')
            .setTokenType(TokenType.FungibleCommon)
            .setDecimals(0)
            .setInitialSupply(0)                 // nothing exists until the issuing body mints
            .setSupplyType(TokenSupplyType.Infinite)
            .setTreasuryAccountId(op.id)
            .setAdminKey(pub)
            .setSupplyKey(pub)                   // only the issuing body can mint / burn
            .setKycKey(pub)                      // only registered buyers can hold the token
            .setFreezeKey(pub)
            .setFreezeDefault(false)
            .setTokenMemo('1 unit = 1 kWh of verified renewable energy')
            .execute(client));
    state.tokenId = receipt.tokenId.toString();
    saveState(state);
    console.log(`\nToken ID: ${state.tokenId}\nhttps://hashscan.io/testnet/token/${state.tokenId}`);
    client.close();
})().catch((e) => { console.error('FAILED:', e.status ? e.status.toString() : e); process.exit(1); });
