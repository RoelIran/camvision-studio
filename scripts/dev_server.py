#!/usr/bin/env python3
"""
CamVision Studio — Local HTTP/HTTPS Dev Server
Zero external dependencies (Python standard library).
Supports serving over LAN and optional HTTPS (--https) for mobile camera testing.
"""

import argparse
import functools
import http.server
import os
import re
import shutil
import socket
import ssl
import subprocess
import sys
import threading
import time
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
CERT_DIR = ROOT_DIR / ".certs"


class CamVisionHandler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        ".js": "application/javascript; charset=utf-8",
        ".mjs": "application/javascript; charset=utf-8",
        ".css": "text/css; charset=utf-8",
        ".html": "text/html; charset=utf-8",
        ".svg": "image/svg+xml",
        ".webmanifest": "application/manifest+json; charset=utf-8",
        ".json": "application/json; charset=utf-8",
    }

    def end_headers(self):
        # Allow camera permissions cleanly & disable stale caching during development
        self.send_header("Permissions-Policy", "camera=(self)")
        self.send_header("Cache-Control", "no-store")
        super().end_headers()


def get_lan_ip() -> str:
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
            s.connect(("8.8.8.8", 80))
            return s.getsockname()[0]
    except OSError:
        return "127.0.0.1"


def ensure_self_signed_cert(lan_ip: str) -> tuple[Path, Path]:
    CERT_DIR.mkdir(exist_ok=True)
    cert_file = CERT_DIR / "cert.pem"
    key_file = CERT_DIR / "key.pem"

    if cert_file.exists() and key_file.exists():
        return cert_file, key_file

    openssl = shutil.which("openssl")
    if not openssl:
        raise RuntimeError(
            "No se encontró 'openssl' en el PATH para generar certificado HTTPS autofirmado.\n"
            "Alternativas rápidas para HTTPS en el celular:\n"
            "  1) Publica gratis en Vercel (`npx vercel --prod`) o Netlify Drop.\n"
            "  2) Usa Cloudflare Tunnel (`cloudflared tunnel --url http://localhost:8080`).\n"
            "  3) Instala OpenSSL y vuelve a ejecutar `python scripts/dev_server.py --https`."
        )

    cmd = [
        openssl,
        "req",
        "-x509",
        "-newkey",
        "rsa:2048",
        "-keyout",
        str(key_file),
        "-out",
        str(cert_file),
        "-days",
        "365",
        "-nodes",
        "-subj",
        f"/CN={lan_ip}",
        "-addext",
        f"subjectAltName=DNS:localhost,IP:127.0.0.1,IP:{lan_ip}",
    ]
    subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    return cert_file, key_file


def start_pinggy_tunnel(port: int):
    """
    Starts a Pinggy HTTPS tunnel over native TLS port 443.
    Works reliably behind university/corporate firewalls that block SSH (22) and Cloudflare (7844).
    """
    import pinggy

    print("Conectando túnel HTTPS por puerto 443 (Pinggy)...", flush=True)
    tunnel = pinggy.start_tunnel(forwardto=f"127.0.0.1:{port}")
    urls = getattr(tunnel, "urls", []) or []
    https_urls = [u for u in urls if u.startswith("https://")]
    if not https_urls:
        tunnel.stop()
        raise RuntimeError("Pinggy no devolvió una URL HTTPS válida.")
    return https_urls[0], tunnel


def start_cloudflare_tunnel(port: int) -> tuple[str, subprocess.Popen]:
    """
    Starts cloudflared directly using HTTP/2 (TCP 443) instead of UDP/QUIC
    so it works reliably behind school/corporate firewalls, drains stderr in
    a background thread to prevent Windows pipe deadlocks, and waits until
    the tunnel connection is actually registered before returning the URL.
    """
    from pycloudflared.util import download, get_info

    info = get_info()
    if not Path(info.executable).exists():
        download(info)

    url_pattern = re.compile(r"(https://[a-zA-Z0-9-]+\.trycloudflare\.com)")

    def launch(protocol: str):
        cmd = [
            info.executable,
            "tunnel",
            "--no-autoupdate",
            "--protocol",
            protocol,
            "--url",
            f"http://127.0.0.1:{port}",
        ]
        proc = subprocess.Popen(
            cmd,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.PIPE,
            encoding="utf-8",
            errors="replace",
        )
        found_url = None
        connected = threading.Event()
        recent_logs = []

        def drain():
            nonlocal found_url
            assert proc.stderr is not None
            for line in proc.stderr:
                clean = line.strip()
                if clean:
                    recent_logs.append(clean)
                    if len(recent_logs) > 25:
                        recent_logs.pop(0)
                m = url_pattern.search(clean)
                if m and not found_url:
                    found_url = m.group(1)
                if "Registered tunnel connection" in clean:
                    connected.set()

        t = threading.Thread(target=drain, daemon=True)
        t.start()

        deadline = time.time() + 25
        while time.time() < deadline:
            if proc.poll() is not None:
                break
            if found_url and connected.is_set():
                return found_url, proc, recent_logs
            time.sleep(0.2)

        proc.terminate()
        return None, None, recent_logs

    # Try HTTP/2 first (best firewall compatibility), fallback to QUIC
    for proto in ("http2", "quic"):
        print(f"Conectando túnel Cloudflare ({proto})...", flush=True)
        url, proc, logs = launch(proto)
        if url and proc:
            return url, proc
        if logs:
            print(f"[AVISO {proto}] Último log: {logs[-1]}", file=sys.stderr, flush=True)

    raise RuntimeError(
        "Cloudflare no pudo registrar la conexión del túnel (posible bloqueo de firewall en esta red)."
    )


def main():
    parser = argparse.ArgumentParser(description="Servidor local para CamVision Studio")
    parser.add_argument("--host", default="0.0.0.0", help="Interfaz de escucha (por defecto 0.0.0.0)")
    parser.add_argument("--port", type=int, default=8080, help="Puerto HTTP/HTTPS (por defecto 8080)")
    parser.add_argument("--https", action="store_true", help="Habilita HTTPS autofirmado para probar cámara desde celular en Wi-Fi")
    parser.add_argument("--tunnel", action="store_true", help="Abre un enlace público HTTPS instantáneo con Cloudflare (HTTP/2) para abrir desde el celular")
    args = parser.parse_args()

    lan_ip = get_lan_ip()
    handler = functools.partial(CamVisionHandler, directory=str(ROOT_DIR))
    httpd = http.server.ThreadingHTTPServer((args.host, args.port), handler)

    scheme = "http"
    if args.https and not args.tunnel:
        try:
            cert_file, key_file = ensure_self_signed_cert(lan_ip)
            context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
            context.load_cert_chain(certfile=str(cert_file), keyfile=str(key_file))
            httpd.socket = context.wrap_socket(httpd.socket, server_side=True)
            scheme = "https"
        except Exception as exc:
            print(f"[ERROR HTTPS] {exc}", file=sys.stderr)
            sys.exit(1)

    # Start HTTP server in a daemon thread first so the tunnel hits a live server immediately
    server_thread = threading.Thread(target=httpd.serve_forever, daemon=True)
    server_thread.start()

    tunnel_url = None
    tunnel_handle = None
    if args.tunnel:
        errors = []
        # 1. Try Pinggy (native TLS port 443 - works behind restrictive firewalls)
        try:
            tunnel_url, tunnel_handle = start_pinggy_tunnel(args.port)
        except Exception as exc:
            errors.append(f"Pinggy: {exc}")

        # 2. Fallback to Cloudflare if Pinggy failed
        if not tunnel_url:
            try:
                tunnel_url, tunnel_handle = start_cloudflare_tunnel(args.port)
            except Exception as exc:
                errors.append(f"Cloudflare: {exc}")

        if not tunnel_url:
            print("[ERROR TÚNEL] No se pudo abrir un enlace público HTTPS:", file=sys.stderr)
            for e in errors:
                print(f"  - {e}", file=sys.stderr)
            print("Instala dependencias con: python -m pip install -r requirements.txt", file=sys.stderr)
            httpd.shutdown()
            sys.exit(1)

    print("=" * 64, flush=True)
    print("  CamVision Studio — Servidor iniciado", flush=True)
    print("=" * 64, flush=True)
    print(f"  Local (PC):      {scheme}://localhost:{args.port}", flush=True)
    print(f"  Red local (LAN): {scheme}://{lan_ip}:{args.port}", flush=True)
    if tunnel_url:
        print(f"  CELULAR (HTTPS): {tunnel_url}", flush=True)
        print("  -> Abre ese link HTTPS directo en Chrome/Safari de tu celular.", flush=True)
    elif scheme == "https":
        print("  Nota móvil: Al abrir desde el celular, acepta la advertencia", flush=True)
        print("              de certificado autofirmado ('Avanzado -> Continuar').", flush=True)
    else:
        print("  Nota móvil: Usa `--tunnel` para obtener un link HTTPS público", flush=True)
        print("              o publica con Vercel / Netlify / Render.", flush=True)
    print("  Pulsa Ctrl+C para detener.", flush=True)
    print("=" * 64, flush=True)

    try:
        while server_thread.is_alive():
            time.sleep(0.5)
    except KeyboardInterrupt:
        print("\nServidor detenido.")
    finally:
        if tunnel_handle:
            try:
                if hasattr(tunnel_handle, "stop"):
                    tunnel_handle.stop()
                elif hasattr(tunnel_handle, "terminate"):
                    tunnel_handle.terminate()
            except Exception:
                pass
        httpd.shutdown()
        httpd.server_close()


if __name__ == "__main__":
    main()
