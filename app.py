"""府城美食大富翁 V4.0 — Flask 主程式。

本機執行：python app.py  然後開啟 http://127.0.0.1:5000
部署（Render）：gunicorn app:app --workers 1 --threads 4
"""

import sys
from pathlib import Path

# 確保無論 Render / gunicorn 從哪個工作目錄啟動，都找得到同層的 game 套件
BASE_DIR = Path(__file__).resolve().parent
if str(BASE_DIR) not in sys.path:
    sys.path.insert(0, str(BASE_DIR))
if not (BASE_DIR / "game" / "__init__.py").exists():
    raise RuntimeError(
        f"找不到 game 資料夾（應位於 {BASE_DIR / 'game'}）。"
        "請確認上傳到 GitHub 時 game/ 資料夾與 app.py 放在同一層（專案根目錄）。"
    )

import mimetypes
import os

from flask import Flask, render_template

from game.api import api

# Windows 的登錄檔有時把 .js 設成 text/plain，Chrome 會拒絕載入 ES 模組（含 Three.js），這裡強制修正
mimetypes.add_type("text/javascript", ".js")
mimetypes.add_type("text/css", ".css")

app = Flask(__name__, static_folder="static", template_folder="templates")
app.config["JSON_AS_ASCII"] = False
app.json.ensure_ascii = False
app.register_blueprint(api)

ASSET_VERSION = "4.0.0"


@app.get("/")
def index():
    return render_template("index.html", asset_version=ASSET_VERSION)


if __name__ == "__main__":
    port = int(os.environ.get("PORT", 5000))
    debug = os.environ.get("FLASK_DEBUG", "0") == "1"
    app.run(host="127.0.0.1" if not os.environ.get("PORT") else "0.0.0.0", port=port, debug=debug)
