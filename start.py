"""Run Saga in your default browser (no native window). Use saga_app.py for the desktop app."""
import webbrowser

from saga import runtime, server


def main() -> None:
    runtime.prepare()
    httpd = server.create_server(desktop=False)
    url = f"http://localhost:{httpd.server_port}/"
    print(f"Saga: {url}\nPress Ctrl+C to stop.")
    webbrowser.open(url)
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        httpd.server_close()


if __name__ == "__main__":
    main()
