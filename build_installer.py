import shutil
import subprocess
import sys
from pathlib import Path


ROOT = Path(__file__).resolve().parent
PAYLOAD = ROOT / "build" / "extension_payload"
DIST_NAME = "皮皮未来AI对话迁移助手安装向导"

FILES = [
    "background.js",
    "content.js",
    "manifest.json",
    "sidepanel.html",
    "sidepanel.css",
    "sidepanel.js",
    "logo.png",
    "README.md",
    "安装说明.md",
]

DIRS = [
    "icons",
]


def prepare_payload() -> None:
    if PAYLOAD.exists():
        shutil.rmtree(PAYLOAD)
    PAYLOAD.mkdir(parents=True, exist_ok=True)

    for file_name in FILES:
        shutil.copy2(ROOT / file_name, PAYLOAD / file_name)

    for dir_name in DIRS:
        shutil.copytree(ROOT / dir_name, PAYLOAD / dir_name)


def main() -> None:
    prepare_payload()

    command = [
        sys.executable,
        "-m",
        "PyInstaller",
        "--noconfirm",
        "--clean",
        "--windowed",
        "--name",
        DIST_NAME,
        "--add-data",
        f"{PAYLOAD};extension_payload",
        "installer.py",
    ]

    subprocess.run(command, cwd=ROOT, check=True)


if __name__ == "__main__":
    main()
