"""Unit tests for get_client_ip."""

import pytest
from starlette.requests import Request

from app.core.client_ip import UNKNOWN_CLIENT_IP, get_client_ip
from app.core.config import settings


def _request(forwarded_for: str | None = None, peer: str | None = "10.0.0.5") -> Request:
    headers = [(b"x-forwarded-for", forwarded_for.encode())] if forwarded_for is not None else []
    scope = {
        "type": "http",
        "method": "POST",
        "path": "/",
        "headers": headers,
        "client": (peer, 443) if peer is not None else None,
    }
    return Request(scope)


def test_get_client_ip_when_no_trusted_proxies_then_peer_address_even_with_header() -> None:
    assert get_client_ip(_request(forwarded_for="198.51.100.1")) == "10.0.0.5"


def test_get_client_ip_when_one_trusted_proxy_then_rightmost_entry_not_client_written_ones(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(settings, "trusted_proxy_hops", 1)

    # The client sent "1.1.1.1"; the proxy appended the real address it saw.
    assert get_client_ip(_request(forwarded_for="1.1.1.1, 203.0.113.7")) == "203.0.113.7"


def test_get_client_ip_when_two_trusted_proxies_then_second_from_right(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "trusted_proxy_hops", 2)

    assert get_client_ip(_request(forwarded_for="1.1.1.1, 203.0.113.7, 10.1.1.1")) == "203.0.113.7"


@pytest.mark.parametrize("header", [None, "", "203.0.113.7"])
def test_get_client_ip_when_header_shorter_than_hops_then_peer_address(
    monkeypatch: pytest.MonkeyPatch, header: str | None
) -> None:
    monkeypatch.setattr(settings, "trusted_proxy_hops", 2)

    assert get_client_ip(_request(forwarded_for=header)) == "10.0.0.5"


def test_get_client_ip_when_no_peer_then_unknown() -> None:
    assert get_client_ip(_request(peer=None)) == UNKNOWN_CLIENT_IP
