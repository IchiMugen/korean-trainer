"""One-time setup of Korean Trainer on a computer (run by setup.bat; safe to re-run).

Creates the Python environment .venv with the packages of requirements.txt (genanki, anki, edge-tts).
Then update.bat builds the deck (voices are made by Microsoft neural TTS, internet needed) and puts it into Anki.
"""
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
VENV_PY = ROOT / ".venv" / "Scripts" / "python.exe"


def main() -> int:
    if sys.version_info < (3, 12):
        print("Нужен Python 3.12 или новее: https://www.python.org/downloads/")
        return 1
    if not VENV_PY.exists():
        print("=== создаю окружение Python (.venv) ===", flush=True)
        subprocess.check_call([sys.executable, "-m", "venv", str(ROOT / ".venv")])
    print("=== ставлю пакеты (несколько минут при первом запуске) ===", flush=True)
    subprocess.check_call([str(VENV_PY), "-m", "pip", "install", "-q", "--upgrade", "pip"])
    subprocess.check_call([str(VENV_PY), "-m", "pip", "install", "-q", "-r", str(ROOT / "requirements.txt")])
    print("\nГотово. Теперь закрой Anki и запусти update.bat — он соберёт колоду «Korean Trainer» и добавит её в Anki.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
