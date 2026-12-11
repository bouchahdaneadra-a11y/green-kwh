#!/usr/bin/env bash
# Diagnostic: is the certificate really written, and do both peers see it?
set -uo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/env.sh"

ID="CERT-DBG-$(date +%s)"
H="$(printf 'dbg' | sha256sum | cut -d' ' -f1)"

banner "1. Org2 registers a producer and issues $ID"
use_identity 2 Admin
invoke RegisterParticipant Admin@org1.example.com PRODUCER
invoke IssueCertificate "$ID" Admin@org1.example.com 2026-11-01T00:00:00Z 2026-11-30T23:59:59Z 100 "$H"
sleep 4

banner "2. read it from peer0.org1 and from peer0.org2"
use_identity 1 Admin; query ReadCertificate "$ID"
use_identity 2 Admin; query ReadCertificate "$ID"

banner "3. all certificates visible from each peer"
use_identity 1 Admin; query GetAllCertificates
use_identity 2 Admin; query GetAllCertificates

banner "4. chaincode containers"
docker ps --format "table {{.Names}}\t{{.Status}}" | grep ccaas
for c in peer0org1_greenkwh_ccaas peer0org2_greenkwh_ccaas; do echo "--- logs $c"; docker logs --tail 12 "$c" 2>&1; done
