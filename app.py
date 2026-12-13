"""府城美食大富翁 V5.2 — Flask 主程式。

本機執行：python app.py  然後開啟 http://127.0.0.1:5000
部署（Render）：gunicorn app:app --workers 1 --threads 4
"""

import gzip
import mimetypes
import os
import threading

from flask import Flask, render_template, request

from game.api import api

# Windows 的登錄檔有時把 .js 設成 text/plain，Chrome 會拒絕載入 ES 模組（含 Three.js），這裡強制修正
mimetypes.add_type("text/javascript", ".js")
mimetypes.add_type("text/css", ".css")

app = Flask(__name__, static_folder="static", template_folder="templates")
app.config["JSON_AS_ASCII"] = False
app.json.ensure_ascii = False
app.register_blueprint(api)

ASSET_VERSION = "5.2.0"

# V5.2：文字類回應（JS / CSS / JSON / HTML）以 gzip 壓縮傳送，Three.js 由約 690KB 降到約 170KB。
# 壓縮後的 ETag 改為「弱 ETag」，瀏覽器重新驗證時仍會得到 304，不會重複下載。
_COMPRESSIBLE = ("text/", "application/json", "application/javascript", "image/svg+xml")
_GZ_CACHE = {}
_GZ_LOCK = threading.Lock()


@app.after_request
def _compress(response):
    if (response.status_code != 200 or response.headers.get("Content-Encoding")
            or "gzip" not in request.headers.get("Accept-Encoding", "").lower()
            or not (response.mimetype or "").startswith(_COMPRESSIBLE)):
        return response
    response.direct_passthrough = False
    data = response.get_data()
    if len(data) < 1024:
        return response
    etag = response.headers.get("ETag")
    if etag:
        with _GZ_LOCK:
            packed = _GZ_CACHE.get(etag)
        if packed is None:
            packed = gzip.compress(data, 6)
            with _GZ_LOCK:
                if len(_GZ_CACHE) > 256:
                    _GZ_CACHE.clear()
                _GZ_CACHE[etag] = packed
        if not etag.startswith("W/"):
            response.headers["ETag"] = "W/" + etag
    else:
        packed = gzip.compress(data, 6)
    response.set_data(packed)
    response.headers["Content-Encoding"] = "gzip"
    response.vary.add("Accept-Encoding")
    return response


@app.get("/")
def index():
    return render_template("index.html", asset_version=ASSET_VERSION)


if __name__ == "__main__":
    port = int(os.environ.get("PORT", 5000))
    debug = os.environ.get("FLASK_DEBUG", "0") == "1"
    app.run(host="127.0.0.1" if not os.environ.get("PORT") else "0.0.0.0", port=port, debug=debug)
