'use strict';
// Reads token info and balances from the mirror node (REST), not from the SDK.
const { loadState, requireField, mirrorGet, MIRROR } = require('../lib/hedera');

(async () => {
    const state = loadState();
    const tokenId = requireField(state, 'tokenId', 'npm run h:token');
    const names = { [state.operatorId]: 'issuing body (treasury)' };
    for (const [n, a] of Object.entries(state.accounts || {})) names[a.id] = n;

    const token = await mirrorGet(`/api/v1/tokens/${tokenId}`);
    console.log(`Token ${tokenId} "${token.name}" (${token.symbol})  [${MIRROR}]`);
    console.log(`  total supply : ${token.total_supply}`);
    console.log(`  treasury     : ${token.treasury_account_id}`);

    const { balances } = await mirrorGet(`/api/v1/tokens/${tokenId}/balances?limit=100`);
    console.log('\nBalances (kWh):');
    for (const b of balances) console.log(`  ${b.account.padEnd(12)} ${String(b.balance).padStart(8)}   ${names[b.account] || ''}`);
})().catch((e) => { console.error('FAILED:', e.message || e); process.exit(1); });
