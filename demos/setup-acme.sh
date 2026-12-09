#!/bin/sh
# A made-up repo (demos/acme-api) at /tmp/acme-orders, with faf-mcp as its
# only MCP server in a project .grok/config.toml.
DEMOS=$(cd "$(dirname "$0")" && pwd)
rm -rf /tmp/acme-orders
mkdir -p /tmp/acme-orders/.grok "$HOME/.cache/faf-demo-grok-home"
cp -R "$DEMOS/acme-api/." /tmp/acme-orders/
printf '[mcp_servers.faf]\ncommand = "npx"\nargs = ["-y", "faf-mcp"]\n' > /tmp/acme-orders/.grok/config.toml
cd /tmp/acme-orders && git init -q && git add -A && git -c user.name=acme -c user.email=dev@acme.example commit -qm init
