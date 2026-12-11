#!/usr/bin/env bash
# Fabric demo with the peer CLI: create, read, update, history + business rules.
set -uo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/env.sh"

ID="CERT-$(date +%s)"
PRODUCER="Admin@org1.example.com"
BUYER="User1@org1.example.com"
METER_HASH="$(printf 'hourly meter readings, solar farm A, November 2026' | sha256sum | cut -d' ' -f1)"

banner "0. Org2 (issuing body) registers participants"
use_identity 2 Admin
invoke RegisterParticipant "$PRODUCER" PRODUCER
invoke RegisterParticipant "$BUYER" BUYER

banner "1. CREATE - Org2 issues $ID (1000 kWh)"
invoke IssueCertificate "$ID" "$PRODUCER" 2026-11-01T00:00:00Z 2026-11-30T23:59:59Z 1000 "$METER_HASH"
sleep 2
banner "2. READ"
query ReadCertificate "$ID" | pretty

banner "3. UPDATE - owner (producer) lists it"
use_identity 1 Admin
invoke ListCertificate "$ID"
banner "4. UPDATE - owner transfers it to the registered buyer"
invoke TransferCertificate "$ID" "$BUYER"
sleep 2
query ReadCertificate "$ID" | pretty

banner "5. UPDATE - the buyer (new owner) retires it = burn, final"
use_identity 1 User1
invoke RetireCertificate "$ID" "ACME Industries - 2026 claim"
sleep 2

banner "6. HISTORY - every state of $ID, with the txId of the transaction that wrote it"
query GetHistory "$ID" | pretty

echo
echo "Done. Certificate: $ID"
