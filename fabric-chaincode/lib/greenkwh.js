'use strict';

/**
 * Green kWh - tokenized renewable energy certificates (Fabric side)
 *
 * Adapted from fabric-samples/asset-transfer-basic.
 *
 * Certificate {id, producer, periodStart, periodEnd, kWh, owner, status, ...}
 * Lifecycle   ISSUED -> LISTED -> TRANSFERRED -> RETIRED (final)
 *             (a TRANSFERRED certificate can be LISTED again for resale)
 *
 * Business rules
 *   R1  Only Org2 (issuing body + grid operator) can issue certificates and
 *       register participants (the Fabric equivalent of Hedera's KYC key).
 *   R2  Only the owner can list, transfer or retire a certificate.
 *   R3  A certificate can only be transferred to a registered BUYER.
 *   R4  Retiring is final: kWh are "burned" (kWh -> 0, retiredKWh = issuedKWh)
 *       and nothing can be done with the certificate afterwards, so the same
 *       energy can never be claimed twice.
 *
 * Identity: the owner of a certificate is the common name (CN) of the X.509
 * certificate of the caller, e.g. "Admin@org1.example.com".
 */

const { Contract } = require('fabric-contract-api');

const ISSUER_MSP = 'Org2MSP';
const CERT = 'Cert';
const PARTICIPANT = 'Participant';
const ROLES = ['PRODUCER', 'BUYER'];
const STATUS = Object.freeze({
    ISSUED: 'ISSUED',
    LISTED: 'LISTED',
    TRANSFERRED: 'TRANSFERRED',
    RETIRED: 'RETIRED',
});

// ---------- helpers (module level, so they are not exposed as transactions)

function sortKeys(value) {
    if (Array.isArray(value)) return value.map(sortKeys);
    if (value && typeof value === 'object') {
        return Object.keys(value).sort().reduce((acc, k) => {
            acc[k] = sortKeys(value[k]);
            return acc;
        }, {});
    }
    return value;
}

// Deterministic JSON: every peer must produce exactly the same bytes.
const stringify = (obj) => JSON.stringify(sortKeys(obj));

function callerId(ctx) {
    const id = ctx.clientIdentity.getID(); // x509::CN=Admin@org1.example.com,OU=admin,...::CN=ca...
    const m = /CN=([^,/:]+)/.exec(id);
    return m ? m[1] : id;
}

function toIso(ts) {
    const seconds = Number(ts.seconds.toString());
    return new Date(seconds * 1000 + Math.floor((ts.nanos || 0) / 1e6)).toISOString();
}

const txTime = (ctx) => toIso(ctx.stub.getTxTimestamp());

function requireIssuer(ctx, action) {
    const msp = ctx.clientIdentity.getMSPID();
    if (msp !== ISSUER_MSP) {
        throw new Error(`${action}: only the issuing body (${ISSUER_MSP}) is allowed, caller MSP is ${msp}`);
    }
}

function requireOwner(ctx, cert, action) {
    const caller = callerId(ctx);
    if (cert.owner !== caller) {
        throw new Error(`${action}: only the owner (${cert.owner}) can do this, caller is ${caller}`);
    }
    return caller;
}

function parseKwh(value) {
    const n = Number(value);
    if (!Number.isInteger(n) || n <= 0) {
        throw new Error(`kWh must be a positive integer, got "${value}"`);
    }
    return n;
}

function parseDate(name, value) {
    const t = Date.parse(value);
    if (Number.isNaN(t)) throw new Error(`${name} must be an ISO-8601 date, got "${value}"`);
    return t;
}

async function readCert(ctx, id) {
    const key = ctx.stub.createCompositeKey(CERT, [id]);
    const data = await ctx.stub.getState(key);
    if (!data || data.length === 0) throw new Error(`Certificate ${id} does not exist`);
    return JSON.parse(data.toString());
}

async function writeCert(ctx, cert) {
    const key = ctx.stub.createCompositeKey(CERT, [cert.id]);
    await ctx.stub.putState(key, Buffer.from(stringify(cert)));
}

async function readParticipant(ctx, id) {
    const key = ctx.stub.createCompositeKey(PARTICIPANT, [id]);
    const data = await ctx.stub.getState(key);
    return data && data.length > 0 ? JSON.parse(data.toString()) : null;
}

async function collect(iterator, mapper) {
    const out = [];
    try {
        let res = await iterator.next();
        while (!res.done) {
            out.push(mapper(res.value));
            res = await iterator.next();
        }
    } finally {
        await iterator.close();
    }
    return out;
}

// ---------- contract

class GreenKwh extends Contract {

    /** R1: the issuing body registers who may hold certificates (KYC-like). */
    async RegisterParticipant(ctx, id, role) {
        requireIssuer(ctx, 'RegisterParticipant');
        if (!id) throw new Error('participant id is required');
        if (!ROLES.includes(role)) throw new Error(`role must be one of ${ROLES.join(', ')}`);
        const participant = { id, role, registeredBy: callerId(ctx), registeredAt: txTime(ctx) };
        await ctx.stub.putState(ctx.stub.createCompositeKey(PARTICIPANT, [id]), Buffer.from(stringify(participant)));
        return stringify(participant);
    }

    async GetParticipant(ctx, id) {
        const p = await readParticipant(ctx, id);
        if (!p) throw new Error(`Participant ${id} is not registered`);
        return stringify(p);
    }

    /**
     * Create: R1 - only Org2 issues, and only from verified meter data
     * (meterDataHash = sha256 of the meter readings file, kept off-chain).
     */
    async IssueCertificate(ctx, id, producer, periodStart, periodEnd, kWh, meterDataHash) {
        requireIssuer(ctx, 'IssueCertificate');
        if (!id) throw new Error('certificate id is required');
        const existing = await ctx.stub.getState(ctx.stub.createCompositeKey(CERT, [id]));
        if (existing && existing.length > 0) throw new Error(`Certificate ${id} already exists`);

        const p = await readParticipant(ctx, producer);
        if (!p || p.role !== 'PRODUCER') throw new Error(`${producer} is not a registered PRODUCER`);

        const start = parseDate('periodStart', periodStart);
        const end = parseDate('periodEnd', periodEnd);
        if (start >= end) throw new Error('periodStart must be before periodEnd');
        const amount = parseKwh(kWh);
        if (!/^[0-9a-f]{64}$/i.test(meterDataHash || '')) {
            throw new Error('meterDataHash must be a sha256 hex string (64 hex characters)');
        }

        const cert = {
            id,
            producer,
            periodStart,
            periodEnd,
            issuedKWh: amount,
            kWh: amount,          // remaining (un-burned) kWh
            retiredKWh: 0,
            owner: producer,
            status: STATUS.ISSUED,
            meterDataHash: meterDataHash.toLowerCase(),
            issuedBy: callerId(ctx),
            issuedAt: txTime(ctx),
        };
        await writeCert(ctx, cert);
        return stringify(cert);
    }

    /** Update: ISSUED/TRANSFERRED -> LISTED (owner only). */
    async ListCertificate(ctx, id) {
        const cert = await readCert(ctx, id);
        requireOwner(ctx, cert, 'ListCertificate');
        if (cert.status !== STATUS.ISSUED && cert.status !== STATUS.TRANSFERRED) {
            throw new Error(`ListCertificate: cannot list a certificate in status ${cert.status}`);
        }
        cert.status = STATUS.LISTED;
        cert.listedAt = txTime(ctx);
        await writeCert(ctx, cert);
        return stringify(cert);
    }

    /** Update: LISTED -> TRANSFERRED (owner only, to a registered BUYER). */
    async TransferCertificate(ctx, id, newOwner) {
        const cert = await readCert(ctx, id);
        const caller = requireOwner(ctx, cert, 'TransferCertificate');
        if (cert.status !== STATUS.LISTED) {
            throw new Error(`TransferCertificate: certificate must be LISTED, current status is ${cert.status}`);
        }
        if (newOwner === caller) throw new Error('TransferCertificate: new owner is already the owner');
        const buyer = await readParticipant(ctx, newOwner);
        if (!buyer || buyer.role !== 'BUYER') {
            throw new Error(`TransferCertificate: ${newOwner} is not a registered BUYER (KYC missing)`);
        }
        cert.previousOwner = cert.owner;
        cert.owner = newOwner;
        cert.status = STATUS.TRANSFERRED;
        cert.transferredAt = txTime(ctx);
        await writeCert(ctx, cert);
        return stringify(cert);
    }

    /** Update: any non-retired status -> RETIRED (owner only). Burns the kWh. Final. */
    async RetireCertificate(ctx, id, beneficiary) {
        const cert = await readCert(ctx, id);
        const caller = requireOwner(ctx, cert, 'RetireCertificate');
        if (cert.status === STATUS.RETIRED) {
            throw new Error(`RetireCertificate: certificate ${id} is already RETIRED (double claim refused)`);
        }
        cert.status = STATUS.RETIRED;
        cert.retiredKWh = cert.kWh;
        cert.kWh = 0;
        cert.retiredBy = caller;
        cert.beneficiary = beneficiary || caller;
        cert.retiredAt = txTime(ctx);
        await writeCert(ctx, cert);
        return stringify(cert);
    }

    /** Read */
    async ReadCertificate(ctx, id) {
        return stringify(await readCert(ctx, id));
    }

    async GetAllCertificates(ctx) {
        const it = await ctx.stub.getStateByPartialCompositeKey(CERT, []);
        const list = await collect(it, (kv) => JSON.parse(kv.value.toString()));
        return stringify(list);
    }

    /**
     * History: every state this certificate went through. `value` is the exact
     * string stored on the ledger, so the link/check scripts can hash it.
     */
    async GetHistory(ctx, id) {
        const key = ctx.stub.createCompositeKey(CERT, [id]);
        const it = await ctx.stub.getHistoryForKey(key);
        const list = await collect(it, (h) => ({
            txId: h.txId,
            timestamp: toIso(h.timestamp),
            isDelete: Boolean(h.isDelete),
            value: h.value ? h.value.toString() : '',
        }));
        if (list.length === 0) throw new Error(`Certificate ${id} does not exist`);
        return JSON.stringify(list);
    }
}

module.exports = GreenKwh;
