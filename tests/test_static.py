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
