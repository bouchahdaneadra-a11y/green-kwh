#!/usr/bin/env bash
# Required observation (track B) on Fabric: operations the chaincode must refuse.
set -uo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/env.sh"

ID="CERT-F$(date +%s)"
PRODUCER="Admin@org1.example.com"
BUYER="User1@org1.example.com"
METER_HASH="$(printf 'forbidden-ops test data' | sha256sum | cut -d' ' -f1)"

show_error() { grep -oE "(Error:|message:).*" | head -n 2; }

banner "setup: register participants, issue and list $ID"
use_identity 2 Admin
invoke RegisterParticipant "$PRODUCER" PRODUCER >/dev/null
invoke RegisterParticipant "$BUYER" BUYER >/dev/null
invoke IssueCertificate "$ID" "$PRODUCER" 2026-11-01T00:00:00Z 2026-11-30T23:59:59Z 500 "$METER_HASH" | tail -n 1
use_identity 1 Admin
invoke ListCertificate "$ID" | tail -n 1
sleep 2

banner "FORBIDDEN 1: transfer by a NON-OWNER (User1 is not the owner)"
use_identity 1 User1
invoke TransferCertificate "$ID" "$BUYER" | show_error

banner "FORBIDDEN 2: transfer to an account that is NOT registered (no KYC)"
use_identity 1 Admin
invoke TransferCertificate "$ID" "stranger@nowhere.example" | show_error

banner "FORBIDDEN 3 (optional): Org1 tries to ISSUE (only Org2 may)"
use_identity 1 Admin
invoke IssueCertificate "CERT-HACK" "$PRODUCER" 2026-11-01T00:00:00Z 2026-11-30T23:59:59Z 999999 "$METER_HASH" | show_error

banner "FORBIDDEN 4 (optional): DOUBLE CLAIM - retire twice"
invoke TransferCertificate "$ID" "$BUYER" | tail -n 1
sleep 2
use_identity 1 User1
invoke RetireCertificate "$ID" "first claim" | tail -n 1
sleep 2
invoke RetireCertificate "$ID" "second claim" | show_error
