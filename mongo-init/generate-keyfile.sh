#!/bin/bash
# Gera keyfile para autenticação do replica set
# Execute UMA VEZ antes de subir o docker-compose

KEYFILE="./mongo-init/keyfile"

if [ -f "$KEYFILE" ]; then
  echo "✅ keyfile já existe."
else
  openssl rand -base64 756 > "$KEYFILE"
  chmod 400 "$KEYFILE"
  echo "✅ keyfile gerado em $KEYFILE"
fi
