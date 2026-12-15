import os
import sys
import time
import signal
import socket
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parent
HOST = "127.0.0.1"
REAL = "--real" in sys.argv
processes = []

python = ROOT / "backend/.venv/bin/python"
next_cli = ROOT / "frontend/node_modules/next/dist/bin/next"

for path in [python, next_cli]:
    if not path.exists():
        sys.exit(f"설치 필요: {path}")

for port in [5001, 3000, 8080]:
    with socket.socket() as sock:
        if sock.connect_ex((HOST, port)) == 0:
            sys.exit(f"기존 서버를 먼저 종료해 주세요: {port}")

def start(name, folder, command, variables):
    print(f"Starting {name}...", flush=True)
    processes.append(subprocess.Popen(
        command,
        cwd=ROOT / folder,
        env={**os.environ, **variables},
        start_new_session=True
    ))

try:
    start("Backend", "backend", [
        str(python), "-m", "flask", "--app", "app",
        "run", "--host", HOST, "--port", "5001"
    ], {
        "HARU_ENV": "development",
        "ENABLE_DEV_MOCK": "false" if REAL else "true",
        "FLASK_DEBUG": "0"
    })

    start("Frontend", "frontend", [
        "node", str(next_cli), "dev",
        "--hostname", HOST, "--port", "3000"
    ], {
        "NEXT_PUBLIC_INTRO_URL": f"http://{HOST}:5001",
        "BACKEND_INTERNAL_URL": f"http://{HOST}:5001",
        "CHATBOT_INTERNAL_URL": f"http://{HOST}:8080"
    })

    chat_command = ["node"]
    if (ROOT / "chatbot/.env").exists():
        chat_command.append("--env-file=.env")
    chat_command.append("server.js")

    start("Chatbot", "chatbot", chat_command, {
        "HOST": HOST,
        "PORT": "8080"
    })

    print("\nHARU: http://127.0.0.1:5001")
    print("Mode:", "REAL" if REAL else "MOCK")
    print("종료: Control + C\n")

    while all(p.poll() is None for p in processes):
        time.sleep(1)

except KeyboardInterrupt:
    pass

finally:
    for p in processes:
        try:
            os.killpg(p.pid, signal.SIGTERM)
        except ProcessLookupError:
            pass
    print("HARU 서버 종료")

