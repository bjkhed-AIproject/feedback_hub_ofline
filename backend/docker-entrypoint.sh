#!/bin/sh
# Apply migrations, then start the API (or the command passed as arguments).
set -e

alembic upgrade head

if [ "$#" -gt 0 ]; then
    exec "$@"
fi

# X-Forwarded-For is believed only when the connection comes from an address in
# FORWARDED_ALLOW_IPS. Never set it to "*": clients could then pick their own IP
# and avoid the rate limits.
exec uvicorn app.main:app \
    --host 0.0.0.0 \
    --port 8000 \
    --proxy-headers \
    --forwarded-allow-ips "${FORWARDED_ALLOW_IPS:-127.0.0.1}"
