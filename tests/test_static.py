"""V2.0：檢查 3D 前端檔案能被 Flask 正確提供（不需要瀏覽器）。"""

import pathlib

import pytest

from app import app

ROOT = pathlib.Path(__file__).resolve().parent.parent
SCENE_MODULES = sorted(p.name for p in (ROOT / "static" / "js" / "scene3d").glob("*.js"))


@pytest.fixture()
def client():
    app.config.update(TESTING=True)
    with app.test_client() as c:
        yield c


def test_index_has_importmap_and_3d_container(client):
    res = client.get("/")
    assert res.status_code == 200
    html = res.get_data(as_text=True)
    assert '<script type="importmap">' in html
    assert "/static/vendor/three/three.module.min.js" in html
    assert 'id="board3d"' in html
    assert 'id="board"' in html  # 2D 棋盤保留（備援 / 無障礙）
    assert 'id="btn-mode"' in html
    # V3.0：事件提示列、時段與音效切換
    assert 'id="b3-banner"' in html
    assert 'id="btn-time"' in html
    assert 'id="btn-sound"' in html
    # V4.0：設定面板、自動切鏡、FPS、開場跳過按鈕文字
    assert 'id="btn-settings"' in html
    assert 'id="b3-settings"' in html
    assert 'id="btn-autocam"' in html
    assert 'id="btn-fps"' in html
    assert 'id="anim-text"' in html
    # V4.1：3D 購買面板（不遮擋動畫）
    assert 'id="b3-decision"' in html


def test_scene_modules_present():
    expected = {"board3d.js", "buildings.js", "characters.js", "props.js", "textures.js", "materials.js", "batching.js", "portraits.js",
                "rig.js", "fx.js", "environment.js", "performer.js",  # V3.0 動畫模組
                "director.js"}  # V4.0 運鏡
    assert expected.issubset(set(SCENE_MODULES))


@pytest.mark.parametrize("path", [
    "/static/vendor/three/three.module.min.js",
    "/static/vendor/three/addons/RoundedBoxGeometry.js",
    "/static/vendor/three/addons/RoomEnvironment.js",
    "/static/vendor/three/addons/BufferGeometryUtils.js",
    "/static/js/main.js",
    "/static/js/boardview.js",
    "/static/js/avatars.js",
    "/static/js/sfx.js",
    "/static/js/anim.js",
    "/static/js/music.js",    # V4.6 背景音樂
    "/static/js/flatart.js",  # V4.5 2D 平面棋盤插畫
] + [f"/static/js/scene3d/{name}" for name in SCENE_MODULES])
def test_js_served_with_javascript_mime(client, path):
    res = client.get(path)
    assert res.status_code == 200
    # ES 模組必須是 JavaScript MIME type，否則 Chrome 會拒絕載入
    assert "javascript" in res.headers["Content-Type"]
    res.close()


def test_three_license_included():
    assert (ROOT / "static" / "vendor" / "three" / "LICENSE").exists()


def test_music_toggle_and_pano_view_present(client):
    """V4.6：背景音樂開關按鈕（首頁與遊戲畫面）與全景視角"""
    html = client.get("/").get_data(as_text=True)
    assert 'id="btn-music"' in html and 'id="btn-music-setup"' in html
    main = (ROOT / "static" / "js" / "main.js").read_text(encoding="utf-8")
    assert '"pano"' in main and "全景" in main
    music = (ROOT / "static" / "js" / "music.js").read_text(encoding="utf-8")
    assert "AudioContext" in music and "setMusicEnabled" in music


def test_big_mode_button_present(client):
    """V4.7：放大遊玩（全螢幕）按鈕"""
    html = client.get("/").get_data(as_text=True)
    assert 'id="btn-big"' in html
    main = (ROOT / "static" / "js" / "main.js").read_text(encoding="utf-8")
    assert "requestFullscreen" in main and "fitBig" in main


def test_title_gate_and_menu_stage_present(client):
    """V4.8：標題畫面、首頁 3D 背景、開場大片"""
    html = client.get("/").get_data(as_text=True)
    assert 'id="title-gate"' in html and 'id="btn-enter"' in html and 'id="menu-stage"' in html
    main = (ROOT / "static" / "js" / "main.js").read_text(encoding="utf-8")
    assert "syncMenuBackdrop" in main and "playGrandOpening" in main
    perf = (ROOT / "static" / "js" / "scene3d" / "performer.js").read_text(encoding="utf-8")
    assert "grandOpening" in perf and "dropToken" in perf and "shockwave" in perf


def test_v5_ui_optimizations_present():
    """V5.0 介面優化：精簡玩家卡片、空白鍵快速鍵、一個畫面的版面、購買面板開啟時不重複按鈕"""
    ui = (ROOT / "static" / "js" / "ui.js").read_text(encoding="utf-8")
    assert "pcard-chips" in ui and "dock-open" in ui
    main = (ROOT / "static" / "js" / "main.js").read_text(encoding="utf-8")
    assert "KEY_ACTIONS" in main and "--fit-h" in main
    css = (ROOT / "static" / "css" / "style.css").read_text(encoding="utf-8")
    assert "var(--fit-h" in css and "body.dock-open #actions" in css


def test_v51_tainan_food_style_assets():
    """V5.1 府城美食風格：店家美食插畫、府城美食古地圖、花磚、紅磚人行道、機車與燈籠串"""
    tex = (ROOT / "static" / "js" / "scene3d" / "textures.js").read_text(encoding="utf-8")
    for name in ("export function drawFood", "export function foodMapTexture", "export function drawMajolica", "export function brickPaveTexture"):
        assert name in tex
    # 10 間店家的招牌美食都有對應插畫
    from game.board_data import BOARD
    foods = [t["food"] for t in BOARD if t["type"] == "store"]
    keys = ["牛肉湯", "擔仔麵", "蝦捲", "碗粿", "鹹粥", "豆花", "水果冰", "煎餅", "冬瓜茶", "豬心"]
    assert all(any(k in f for k in keys) for f in foods), foods
    for k in keys:
        assert f'f.includes("{k}")' in tex
    b3 = (ROOT / "static" / "js" / "scene3d" / "board3d.js").read_text(encoding="utf-8")
    assert "foodMapTexture" in b3 and "brickPaveTexture" in b3 and "makeScooter" in b3
    flat = (ROOT / "static" / "js" / "flatart.js").read_text(encoding="utf-8")
    assert "foodMapTexture" in flat


def test_v52_accessibility_markup():
    html = (ROOT / "templates" / "index.html").read_text(encoding="utf-8")
    assert html.count("<main") == 1 and "</main>" in html
    assert '<h1 class="sr-only">' in html  # 遊戲畫面也有一級標題
    assert '<h3 id="' not in html  # 視窗標題為 h2，層級不跳號
    css = (ROOT / "static" / "css" / "style.css").read_text(encoding="utf-8")
    assert ".sr-only" in css and "color-mix(in srgb, var(--c) 62%" in css
    main = (ROOT / "static" / "js" / "main.js").read_text(encoding="utf-8")
    assert "lostPrompt" in main  # 遊戲失效時提供回首頁
