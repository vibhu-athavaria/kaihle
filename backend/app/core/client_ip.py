"""Resolve the client's IP address for per-IP rate limiting."""

from fastapi import Request

from app.core.config import settings

UNKNOWN_CLIENT_IP = "unknown"


def get_client_ip(request: Request) -> str:
    """Return the address of the client that reached our first trusted proxy.

    Each trusted proxy appends the address it received the connection from to
    X-Forwarded-For, so the real client is the entry `trusted_proxy_hops` places from the
    right. Entries further left were written by the client and can be anything. With no
    trusted proxies, or a header shorter than expected, the TCP peer address is used.
    """
    peer = request.client.host if request.client else UNKNOWN_CLIENT_IP
    hops = settings.trusted_proxy_hops
    if hops == 0:
        return peer
    forwarded = [part.strip() for part in request.headers.get("x-forwarded-for", "").split(",") if part.strip()]
    if len(forwarded) < hops:
        return peer
    return forwarded[-hops]
