import os
import shutil
import subprocess
import sys
import tkinter as tk
from pathlib import Path
from tkinter import messagebox


APP_NAME = "皮皮未来 · AI 对话迁移助手"
AUTHOR = "周一"
TARGET_DIR = Path.home() / "AppData" / "Local" / "PipiFuture" / "AIChatMigrationExtension"
PAYLOAD_DIRNAME = "extension_payload"


def get_payload_root() -> Path:
    if getattr(sys, "_MEIPASS", None):
        candidate = Path(sys._MEIPASS) / PAYLOAD_DIRNAME
        if candidate.exists():
            return candidate
    return Path(__file__).resolve().parent


def open_url(url: str) -> None:
    if os.name == "nt":
        os.startfile(url)  # type: ignore[attr-defined]
        return
    subprocess.Popen(["xdg-open", url])


def open_path(path: Path) -> None:
    path.mkdir(parents=True, exist_ok=True)
    if os.name == "nt":
        os.startfile(str(path))  # type: ignore[attr-defined]
        return
    subprocess.Popen(["xdg-open", str(path)])


def copy_extension_files(log_widget: tk.Text) -> None:
    source_root = get_payload_root()
    if not source_root.exists():
        raise FileNotFoundError("未找到扩展安装文件。")

    TARGET_DIR.mkdir(parents=True, exist_ok=True)
    for item in source_root.iterdir():
        if item.name in {"build", "dist", "__pycache__", "installer.py", "build_installer.py"}:
            continue
        target = TARGET_DIR / item.name
        if item.is_dir():
            if target.exists():
                shutil.rmtree(target)
            shutil.copytree(item, target)
        else:
            shutil.copy2(item, target)

    append_log(log_widget, f"扩展文件已写入：{TARGET_DIR}")


def append_log(widget: tk.Text, text: str) -> None:
    widget.configure(state="normal")
    widget.insert("end", f"{text}\n")
    widget.see("end")
    widget.configure(state="disabled")


def build_ui() -> tk.Tk:
    root = tk.Tk()
    root.title(APP_NAME)
    root.geometry("760x620")
    root.minsize(720, 580)
    root.configure(bg="#eef4f8")

    container = tk.Frame(root, bg="#eef4f8", padx=24, pady=24)
    container.pack(fill="both", expand=True)

    hero = tk.Frame(container, bg="#ffffff", highlightbackground="#d5e1ea", highlightthickness=1)
    hero.pack(fill="x")

    logo_path = get_payload_root() / "logo.png"
    logo_image = None
    if logo_path.exists():
        try:
            logo_image = tk.PhotoImage(file=str(logo_path))
            if logo_image.width() > 88:
                ratio = max(1, logo_image.width() // 88)
                logo_image = logo_image.subsample(ratio, ratio)
        except tk.TclError:
            logo_image = None

    if logo_image is not None:
        logo_label = tk.Label(hero, image=logo_image, bg="#ffffff")
        logo_label.image = logo_image
        logo_label.pack(side="left", padx=(20, 14), pady=20)

    copy = tk.Frame(hero, bg="#ffffff")
    copy.pack(fill="x", expand=True, padx=(0, 20), pady=20)

    tk.Label(
        copy,
        text="皮皮未来",
        bg="#ffffff",
        fg="#4f80ad",
        font=("Microsoft YaHei UI", 10, "bold"),
    ).pack(anchor="w")
    tk.Label(
        copy,
        text="AI 对话迁移助手",
        bg="#ffffff",
        fg="#17314a",
        font=("Microsoft YaHei UI", 24, "bold"),
    ).pack(anchor="w", pady=(6, 0))
    tk.Label(
        copy,
        text="把 Kimi 与豆包历史对话导出成 Markdown / CSV，方便迁移到 OpenClaw 和个人知识库。",
        bg="#ffffff",
        fg="#647789",
        justify="left",
        wraplength=480,
        font=("Microsoft YaHei UI", 11),
    ).pack(anchor="w", pady=(8, 0))
    tk.Label(
        copy,
        text=f"作者：{AUTHOR}",
        bg="#ffffff",
        fg="#647789",
        font=("Microsoft YaHei UI", 10),
    ).pack(anchor="w", pady=(12, 0))

    steps = tk.Frame(container, bg="#ffffff", highlightbackground="#d5e1ea", highlightthickness=1, padx=18, pady=18)
    steps.pack(fill="x", pady=(16, 0))
    tk.Label(
        steps,
        text="使用步骤",
        bg="#ffffff",
        fg="#17314a",
        font=("Microsoft YaHei UI", 14, "bold"),
    ).pack(anchor="w")
    for line in [
        "1. 点击“安装扩展文件”，将浏览器扩展复制到本地固定目录。",
        "2. 点击“打开扩展管理页”，在 Chrome/Edge 中开启开发者模式。",
        "3. 点击“打开扩展目录”，选择该目录进行“加载已解压的扩展程序”。",
        "4. 安装完成后，在 Kimi 或豆包页面点击扩展图标，打开右侧迁移面板。",
    ]:
        tk.Label(
            steps,
            text=line,
            bg="#ffffff",
            fg="#4f5f6e",
            justify="left",
            wraplength=660,
            font=("Microsoft YaHei UI", 11),
        ).pack(anchor="w", pady=(8, 0))

    button_row = tk.Frame(container, bg="#eef4f8")
    button_row.pack(fill="x", pady=(16, 0))

    log_widget = tk.Text(
        container,
        height=12,
        bg="#10263b",
        fg="#eff7ff",
        insertbackground="#eff7ff",
        relief="flat",
        padx=12,
        pady=12,
        font=("Consolas", 10),
    )
    log_widget.pack(fill="both", expand=True, pady=(16, 0))
    log_widget.configure(state="disabled")

    def install_extension() -> None:
        try:
            copy_extension_files(log_widget)
            messagebox.showinfo("安装成功", f"扩展文件已复制到：\n{TARGET_DIR}")
        except Exception as exc:
            append_log(log_widget, f"安装失败：{exc}")
            messagebox.showerror("安装失败", str(exc))

    def open_extensions_page() -> None:
        try:
            open_url("chrome://extensions")
            append_log(log_widget, "已尝试打开 chrome://extensions。")
        except Exception as exc:
            append_log(log_widget, f"打开扩展管理页失败：{exc}")
            messagebox.showerror("打开失败", str(exc))

    def open_target_dir() -> None:
        try:
            open_path(TARGET_DIR)
            append_log(log_widget, f"已打开扩展目录：{TARGET_DIR}")
        except Exception as exc:
            append_log(log_widget, f"打开目录失败：{exc}")
            messagebox.showerror("打开失败", str(exc))

    def open_supported_sites() -> None:
        try:
            open_url("https://kimi.moonshot.cn/")
            open_url("https://www.doubao.com/")
            append_log(log_widget, "已尝试打开 Kimi 与豆包。")
        except Exception as exc:
            append_log(log_widget, f"打开平台失败：{exc}")
            messagebox.showerror("打开失败", str(exc))

    for text, command in [
        ("安装扩展文件", install_extension),
        ("打开扩展管理页", open_extensions_page),
        ("打开扩展目录", open_target_dir),
        ("打开 Kimi / 豆包", open_supported_sites),
    ]:
        tk.Button(
            button_row,
            text=text,
            command=command,
            bg="#194a74",
            fg="#ffffff",
            activebackground="#173a5b",
            activeforeground="#ffffff",
            relief="flat",
            padx=18,
            pady=10,
            font=("Microsoft YaHei UI", 11, "bold"),
        ).pack(side="left", padx=(0, 10))

    append_log(log_widget, "安装向导已就绪。")
    append_log(log_widget, f"目标扩展目录：{TARGET_DIR}")
    state_path = get_payload_root() / "manifest.json"
    if state_path.exists():
        append_log(log_widget, f"当前安装源：{state_path.parent}")

    return root


if __name__ == "__main__":
    app = build_ui()
    app.mainloop()
