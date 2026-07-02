#!/bin/sh
RELAY_HOST="${RELAY_HOST:-localhost}"
BACKEND_UPSTREAM="${BACKEND_UPSTREAM:-backend:4050}"
DNS_RESOLVER="${DNS_RESOLVER:-127.0.0.11}"
sed -i "s/data-relay-host=\"localhost\"/data-relay-host=\"${RELAY_HOST}\"/g" /usr/share/nginx/html/index.html
sed -i "s|http://__BACKEND_UPSTREAM__|http://${BACKEND_UPSTREAM}|g" /etc/nginx/conf.d/default.conf
sed -i "s|resolver 127.0.0.11|resolver ${DNS_RESOLVER}|g" /etc/nginx/conf.d/default.conf
exec "$@"
