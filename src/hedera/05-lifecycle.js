'use strict';
// Mint -> distribute -> sell -> retire (burn).   Usage: npm run h:lifecycle [kWh]   (default 1000)
//   1. issuing body mints N kWh (needs the supply key)
//   2. treasury -> producer
//   3. producer -> buyer1  (a sale of 60 %)
//   4. buyer1 retires 25 % of N: sends the units back to the treasury, then the supply key burns them
const { TokenMintTransaction, TokenBurnTransaction, TransferTransaction, TokenId } = require('@hiero-ledger/sdk');
const { operator, operatorClient, loadState, requireField, account, step } = require('../lib/hedera');

(async () => {
    const N = Number(process.argv[2] || 1000);
    const sold = Math.round(N * 0.6);
    const retired = Math.round(N * 0.25);
    const client = operatorClient();
    const op = operator();
    const state = loadState();
    const tid = TokenId.fromString(requireField(state, 'tokenId', 'npm run h:token'));
    const producer = account(state, 'producer');
    const buyer1 = account(state, 'buyer1');

    const mint = await step(`MINT ${N} kWh to the treasury`, client, () =>
        new TokenMintTransaction().setTokenId(tid).setAmount(N).execute(client));
    console.log(`    new total supply: ${mint.receipt.totalSupply.toString()}\n`);

    await step(`TRANSFER ${N} treasury -> producer`, client, () =>
        new TransferTransaction()
            .addTokenTransfer(tid, op.id, -N)
            .addTokenTransfer(tid, producer.id, N)
            .execute(client));

    const sale = await new TransferTransaction()
        .addTokenTransfer(tid, producer.id, -sold)
        .addTokenTransfer(tid, buyer1.id, sold)
        .freezeWith(client)
        .sign(producer.key); // the sender (owner) must sign
    await step(`TRANSFER ${sold} producer -> buyer1 (sale)`, client, () => sale.execute(client));

    const back = await new TransferTransaction()
        .addTokenTransfer(tid, buyer1.id, -retired)
        .addTokenTransfer(tid, op.id, retired)
        .freezeWith(client)
        .sign(buyer1.key);
    await step(`RETIRE step 1/2: buyer1 -> treasury (${retired})`, client, () => back.execute(client));

    const burn = await step(`RETIRE step 2/2: BURN ${retired} kWh`, client, () =>
        new TokenBurnTransaction().setTokenId(tid).setAmount(retired).execute(client));
    console.log(`    new total supply: ${burn.receipt.totalSupply.toString()}`);
    console.log('\nNow run: npm run h:balances');
    client.close();
})().catch((e) => { console.error('FAILED:', e.status ? e.status.toString() : e); process.exit(1); });
