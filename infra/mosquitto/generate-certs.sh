#!/usr/bin/env bash
# Generate local CA + TLS server certificates and Mosquitto password file for Docker Compose.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CERT_DIR="${SCRIPT_DIR}/certs"
mkdir -p "${CERT_DIR}"

echo "[1/4] Generating Root CA..."
openssl genrsa -out "${CERT_DIR}/ca.key" 2048
openssl req -x509 -new -nodes -key "${CERT_DIR}/ca.key" -sha256 -days 1825 \
  -subj "/CN=AQ-IoT-Root-CA" \
  -out "${CERT_DIR}/ca.crt"

echo "[2/4] Generating Mosquitto Server CSR & Cert (SAN: mosquitto, localhost, 127.0.0.1)..."
openssl genrsa -out "${CERT_DIR}/server.key" 2048
cat > "${CERT_DIR}/san.cnf" <<EOF
[req]
distinguished_name = req_distinguished_name
req_extensions = v3_req
prompt = no

[req_distinguished_name]
CN = mosquitto

[v3_req]
subjectAltName = @alt_names

[alt_names]
DNS.1 = mosquitto
DNS.2 = localhost
IP.1  = 127.0.0.1
EOF

openssl req -new -key "${CERT_DIR}/server.key" -out "${CERT_DIR}/server.csr" -config "${CERT_DIR}/san.cnf"
openssl x509 -req -in "${CERT_DIR}/server.csr" -CA "${CERT_DIR}/ca.crt" -CAkey "${CERT_DIR}/ca.key" \
  -CAcreateserial -out "${CERT_DIR}/server.crt" -days 825 -sha256 \
  -extensions v3_req -extfile "${CERT_DIR}/san.cnf"

echo "[3/4] Creating Mosquitto password file via Docker..."
docker run --rm -v "${SCRIPT_DIR}:/mosquitto/config" eclipse-mosquitto:2 sh -c '
  mosquitto_passwd -b -c /mosquitto/config/passwd AQ-001 change_device_aq001_pass &&
  mosquitto_passwd -b    /mosquitto/config/passwd svc-backend change_backend_mqtt_pass &&
  mosquitto_passwd -b    /mosquitto/config/passwd svc-alerts-ro change_alerts_ro_pass
'

echo "[4/4] Done! Certs in ${CERT_DIR}, passwd in ${SCRIPT_DIR}/passwd"
