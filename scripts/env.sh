#!/usr/bin/env bash
# Shared settings, sourced by the other scripts. Reads ../.env
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(dirname "$SCRIPT_DIR")"
if [ -f "$PROJECT_DIR/.env" ]; then set -a; source <(tr -d '\r' < "$PROJECT_DIR/.env"); set +a; fi
: "${TEST_NETWORK_PATH:?Set TEST_NETWORK_PATH in .env (.../fabric-samples/test-network)}"

TN="$(cd "$TEST_NETWORK_PATH" && pwd)"
CHANNEL="${FABRIC_CHANNEL:-mychannel}"
CC="${FABRIC_CC_NAME:-greenkwh}"

export PATH="$TN/../bin:$PATH"
export FABRIC_CFG_PATH="$TN/../config/"
export CORE_PEER_TLS_ENABLED=true

ORDERER_CA="$TN/organizations/ordererOrganizations/example.com/orderers/orderer.example.com/msp/tlscacerts/tlsca.example.com-cert.pem"
ORG1_PEER_TLS="$TN/organizations/peerOrganizations/org1.example.com/peers/peer0.org1.example.com/tls/ca.crt"
ORG2_PEER_TLS="$TN/organizations/peerOrganizations/org2.example.com/peers/peer0.org2.example.com/tls/ca.crt"

# use_identity <1|2> <Admin|User1>  -> act as that user of that org
use_identity() {
  local org="$1" user="$2"
  export CORE_PEER_LOCALMSPID="Org${org}MSP"
  export CORE_PEER_TLS_ROOTCERT_FILE="$TN/organizations/peerOrganizations/org${org}.example.com/peers/peer0.org${org}.example.com/tls/ca.crt"
  export CORE_PEER_MSPCONFIGPATH="$TN/organizations/peerOrganizations/org${org}.example.com/users/${user}@org${org}.example.com/msp"
  if [ "$org" = "1" ]; then export CORE_PEER_ADDRESS=localhost:7051; else export CORE_PEER_ADDRESS=localhost:9051; fi
  echo "   [identity: ${user}@org${org}.example.com]"
}

# invoke <Function> [args...]  -> endorsed by BOTH orgs (default policy = majority of 2 = both)
invoke() {
  local fn="$1"; shift
  local args="" a
  for a in "$@"; do args+="\"$a\","; done
  args="[${args%,}]"
  echo "   invoke $fn $*"
  peer chaincode invoke -o localhost:7050 --ordererTLSHostnameOverride orderer.example.com \
    --tls --cafile "$ORDERER_CA" -C "$CHANNEL" -n "$CC" \
    --peerAddresses localhost:7051 --tlsRootCertFiles "$ORG1_PEER_TLS" \
    --peerAddresses localhost:9051 --tlsRootCertFiles "$ORG2_PEER_TLS" --waitForEvent \
    -c "{\"function\":\"$fn\",\"Args\":$args}" 2>&1 | quiet
}

# query <Function> [args...]  -> read-only, answered by one peer, nothing is written
query() {
  local fn="$1"; shift
  local args="" a
  for a in "$@"; do args+="\"$a\","; done
  args="[${args%,}]"
  echo "   query  $fn $*"
  peer chaincode query -C "$CHANNEL" -n "$CC" -c "{\"function\":\"$fn\",\"Args\":$args}" 2>&1 | quiet
}

# keep only the useful lines (hide the long grpc INFO noise of the peer CLI)
quiet() { grep -E 'ClientWait|chaincodeInvokeOrQuery|^Error|^\{"|^\[\{|^\[\]' || true; }
pretty() { if command -v jq >/dev/null 2>&1; then jq . 2>/dev/null || cat; else cat; fi; }
banner() { echo; echo "=================== $* ==================="; }
