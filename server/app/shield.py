"""Protection that every request and answer goes through."""

import json

MAX_BODY = 200_000  # the longest program is 20 000 characters, and JSON can make it 6 times longer

# Python needs WebAssembly. The editor and the pictures need inline styles.
# Nothing may load from, or send to, any other website.
CONTENT_POLICY = "; ".join((  # noqa: FLY002
    "default-src 'self'",
    "script-src 'self' 'wasm-unsafe-eval'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    "font-src 'self' data:",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
))
HEADERS = {
    "Content-Security-Policy": CONTENT_POLICY,
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "same-origin",
    "Cross-Origin-Opener-Policy": "same-origin",
    "Cross-Origin-Resource-Policy": "same-origin",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
}


class Shield:
    """Adds security headers, and refuses huge requests and changes asked by other websites."""

    def __init__(self, app, https=False):
        self.app = app
        self.https = https
        headers = dict(HEADERS)
        if https:
            headers["Strict-Transport-Security"] = "max-age=31536000"
        self.headers = [(name.lower().encode(), value.encode()) for name, value in headers.items()]

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)

        async def send_safely(message):
            if message["type"] == "http.response.start":
                extra = list(self.headers)
                if scope["path"].startswith("/api/"):
                    extra.append((b"cache-control", b"no-store"))
                message = {**message, "headers": [*message["headers"], *extra]}
            await send(message)

        async def answer(status, headers, body=b""):
            length = (b"content-length", str(len(body)).encode())
            await send_safely({"type": "http.response.start", "status": status, "headers": [*headers, length]})
            await send_safely({"type": "http.response.body", "body": body})

        async def refuse(status, reason):
            await answer(status, [(b"content-type", b"application/json")], json.dumps({"detail": reason}).encode())

        asked = dict(scope["headers"])
        # Browsers say where a request comes from. Other websites may link to us, not act for a learner.
        if scope["method"] not in ("GET", "HEAD") and asked.get(b"sec-fetch-site") in (b"cross-site", b"same-site"):
            return await refuse(403, "other_website")
        host = asked.get(b"host", b"")
        # One address only, so that the login works everywhere, and always encrypted.
        # The program in front, such as a tunnel, says how the visitor came.
        if self.https and (host.startswith(b"www.") or asked.get(b"x-forwarded-proto") == b"http"):
            query = b"?" + scope["query_string"] if scope["query_string"] else b""
            return await answer(308, [(b"location", b"https://" + host.removeprefix(b"www.") + scope["raw_path"] + query)])
        length = asked.get(b"content-length", b"0")
        if not length.isdigit() or int(length) > MAX_BODY:
            return await refuse(413, "too_big")

        if b"content-length" in asked or scope["method"] in ("GET", "HEAD"):
            return await self.app(scope, receive, send_safely)

        # A request that does not tell its length is read here first, never beyond the limit.
        body, more = b"", True
        while more:
            message = await receive()
            if message["type"] == "http.disconnect":
                return None
            body += message.get("body", b"")
            more = message.get("more_body", False)
            if len(body) > MAX_BODY:
                return await refuse(413, "too_big")
        whole = {"type": "http.request", "body": body, "more_body": False}

        async def replay():
            nonlocal whole
            if whole is not None:
                message, whole = whole, None
                return message
            return await receive()

        return await self.app(scope, replay, send_safely)
