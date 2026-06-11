#!/bin/sh
RELAY_HOST="${RELAY_HOST:-localhost}"
sed -i "s/data-relay-host=\"localhost\"/data-relay-host=\"${RELAY_HOST}\"/g" /usr/share/nginx/html/index.html
exec "$@"
