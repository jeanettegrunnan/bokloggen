"""Minimal etterligning av GitHubs Contents API, kun for lokal testing av synk.

Kjør:  python tools/mock-github.py          (lytter på http://localhost:5174)
Token: test-token. Repo: test/data (privat), test/public (offentlig).
Alt ligger i minnet og forsvinner når serveren stoppes.
"""
import base64, hashlib, json, re, sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import unquote

FILES = {}  # path -> bytes
TOKEN = "test-token"
REPOS = {"test/data": True, "test/public": False}


def blob_sha(data: bytes) -> str:
    return hashlib.sha1(b"blob %d\0" % len(data) + data).hexdigest()


class H(BaseHTTPRequestHandler):
    def log_message(self, *a):
        if "-v" in sys.argv:
            super().log_message(*a)

    def _send(self, code, body=b"", ctype="application/json"):
        if isinstance(body, (dict, list)):
            body = json.dumps(body).encode()
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Headers", "authorization, accept, content-type, x-github-api-version")
        self.send_header("Access-Control-Allow-Methods", "GET, PUT, DELETE, OPTIONS")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self):
        self._send(204)

    def _auth(self):
        if self.headers.get("Authorization") != f"Bearer {TOKEN}":
            self._send(401, {"message": "Bad credentials"})
            return False
        return True

    def _route(self):
        m = re.match(r"^/repos/([^/]+/[^/]+)(?:/contents/(.+))?$", self.path.split("?")[0])
        return (m.group(1), unquote(m.group(2)) if m.group(2) else None) if m else (None, None)

    def do_GET(self):
        if not self._auth():
            return
        repo, path = self._route()
        if repo not in REPOS:
            return self._send(404, {"message": "Not Found"})
        if path is None:
            return self._send(200, {"private": REPOS[repo], "permissions": {"push": True}})
        key = f"{repo}/{path}"
        if key not in FILES:
            return self._send(404, {"message": "Not Found"})
        data = FILES[key]
        if "raw" in (self.headers.get("Accept") or ""):
            return self._send(200, data, "application/octet-stream")
        b64 = base64.encodebytes(data).decode()  # med linjeskift, som GitHub
        self._send(200, {"path": path, "sha": blob_sha(data), "encoding": "base64", "content": b64})

    def _body(self):
        return json.loads(self.rfile.read(int(self.headers.get("Content-Length", 0))) or b"{}")

    def do_PUT(self):
        if not self._auth():
            return
        repo, path = self._route()
        if repo not in REPOS or not path:
            return self._send(404, {"message": "Not Found"})
        body = self._body()
        key = f"{repo}/{path}"
        if key in FILES:
            if not body.get("sha"):
                return self._send(422, {"message": "Invalid request.\n\n\"sha\" wasn't supplied."})
            if body["sha"] != blob_sha(FILES[key]):
                return self._send(409, {"message": f"{path} does not match {body['sha']}"})
        data = base64.b64decode(body["content"])
        FILES[key] = data
        self._send(200, {"content": {"sha": blob_sha(data), "path": path}, "commit": {"message": body.get("message")}})

    def do_DELETE(self):
        if not self._auth():
            return
        repo, path = self._route()
        key = f"{repo}/{path}"
        if key not in FILES:
            return self._send(404, {"message": "Not Found"})
        if self._body().get("sha") != blob_sha(FILES[key]):
            return self._send(409, {"message": "sha does not match"})
        del FILES[key]
        self._send(200, {"commit": {}})


if __name__ == "__main__":
    print("Mock GitHub på http://localhost:5174")
    ThreadingHTTPServer(("127.0.0.1", 5174), H).serve_forever()
