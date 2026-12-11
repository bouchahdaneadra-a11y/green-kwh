#!/usr/bin/env bash
# Starts the Fabric test network and deploys the chaincode as a service (CCaaS).
set -euo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/env.sh"

# remove an old chaincode service image/containers (avoids "image already exists")
docker rm -f "peer0org1_${CC}_ccaas" "peer0org2_${CC}_ccaas" >/dev/null 2>&1 || true
docker rmi -f "${CC}_ccaas_image:latest" >/dev/null 2>&1 || true

cd "$TN"
./network.sh down
./network.sh up createChannel -c "$CHANNEL"
./network.sh deployCCAAS -c "$CHANNEL" -ccn "$CC" -ccp "$PROJECT_DIR/fabric-chaincode"
echo
echo "Fabric is up and chaincode '$CC' is deployed on channel '$CHANNEL'."
