"""府城美食大富翁 V4.0 — Flask 主程式。

本機執行：python app.py  然後開啟 http://127.0.0.1:5000
部署（Render）：gunicorn app:app --workers 1 --threads 4
"""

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

ASSET_VERSION = "4.2.0"


@app.get("/")
def index():
    return render_template("index.html", asset_version=ASSET_VERSION)


if __name__ == "__main__":
    port = int(os.environ.get("PORT", 5000))
    debug = os.environ.get("FLASK_DEBUG", "0") == "1"
    app.run(host="127.0.0.1" if not os.environ.get("PORT") else "0.0.0.0", port=port, debug=debug)
