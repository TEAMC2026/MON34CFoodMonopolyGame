"""Flask JSON API 測試。"""
import pytest

from app import app


@pytest.fixture()
def client():
    app.config["TESTING"] = True
    with app.test_client() as c:
        yield c


PLAYERS = [{"name": "小明", "character": "rabbit"}, {"name": "小華", "character": "fox"}]


def create(client, **extra):
    res = client.post("/api/games", json={"players": PLAYERS, "time_limit_minutes": 30, **extra})
    assert res.status_code == 201, res.get_json()
    return res.get_json()["state"]


def test_index_and_static(client):
    res = client.get("/")
    assert res.status_code == 200
    assert "府城美食 大富翁" in res.get_data(as_text=True)
    for path in ["/static/css/style.css", "/static/js/main.js", "/static/js/ui.js", "/static/js/board.js",
                 "/static/js/api.js", "/static/js/anim.js", "/static/js/util.js"]:
        assert client.get(path).status_code == 200, path


def test_meta(client):
    data = client.get("/api/meta").get_json()
    assert data["ok"] and len(data["board"]) == 24
    assert data["rules"]["start_cash"] == 2000
    assert data["rules"]["seat_bonus"] == 150
    assert len(data["characters"]) >= 4
    assert len(data["event_cards"]) == 10


def test_create_and_get(client):
    s = create(client)
    assert s["phase"] == "await_roll" and len(s["players"]) == 2
    got = client.get(f"/api/games/{s['id']}").get_json()["state"]
    assert got["version"] == s["version"]


@pytest.mark.parametrize("body", [
    {"players": PLAYERS[:1]},
    {"players": PLAYERS * 3},
    {"players": [PLAYERS[0], {**PLAYERS[1], "character": "rabbit"}]},
    {"players": PLAYERS, "time_limit_minutes": 7},
    {"players": "abc"},
    {},
])
def test_create_validation(client, body):
    res = client.post("/api/games", json=body)
    assert res.status_code == 400
    assert res.get_json()["ok"] is False


def test_action_flow_and_stale_version(client):
    s = create(client, seed=5)
    url = f"/api/games/{s['id']}/action"
    res = client.post(url, json={"action": "roll", "player": 0, "version": s["version"]})
    assert res.status_code == 200
    s2 = res.get_json()["state"]
    assert any(e["type"] == "dice" for e in s2["events"])
    assert s2["version"] == s["version"] + 1
    # 重複點擊（舊版本）會被拒絕，並回傳最新狀態
    dup = client.post(url, json={"action": "roll", "player": 0, "version": s["version"]})
    assert dup.status_code == 409
    assert dup.get_json()["state"]["version"] == s2["version"]
    # 錯誤玩家
    bad = client.post(url, json={"action": "confirm", "player": 1, "version": s2["version"]})
    assert bad.status_code == 400
    # 未知操作
    bad = client.post(url, json={"action": "hack", "player": 0, "version": s2["version"]})
    assert bad.status_code == 400


def test_unknown_game(client):
    assert client.get("/api/games/nope").status_code == 404
    assert client.post("/api/games/nope/action", json={}).status_code == 404


def test_restart_only_after_game_over(client):
    s = create(client)
    res = client.post(f"/api/games/{s['id']}/restart", json={})
    assert res.status_code == 400


def test_play_full_game_via_api(client):
    s = create(client, seed=11)
    url = f"/api/games/{s['id']}/action"
    import random
    r = random.Random(3)
    for _ in range(5000):
        if s["phase"] == "game_over":
            break
        a = r.choice(s["actions"])
        data = {}
        me = s["players"][s["current"]]
        if a == "answer":
            data = {"choice": r.randrange(3)}
        elif a in ("sell", "choose_boost"):
            data = {"tile": r.choice(me["properties"])}
        elif a == "declare_bankruptcy":
            a, data = "sell", {"tile": r.choice(me["properties"])}
        res = client.post(url, json={"action": a, "player": s["current"], "version": s["version"], "data": data})
        assert res.status_code == 200, res.get_json()
        s = res.get_json()["state"]
    assert s["phase"] == "game_over"
    assert s["results"]["ranking"]
    # 結束後不可再操作
    res = client.post(url, json={"action": "confirm", "player": s["current"], "version": s["version"]})
    assert res.status_code == 400
    # 重新開始：保留玩家與角色，資料恢復初始
    res = client.post(f"/api/games/{s['id']}/restart", json={})
    assert res.status_code == 200
    s = res.get_json()["state"]
    assert s["phase"] == "await_roll" and s["results"] is None
    assert [p["name"] for p in s["players"]] == ["小明", "小華"]
    assert all(p["cash"] == 2000 + 150 * p["id"] and p["position"] == 0 and not p["properties"] for p in s["players"])


def test_five_minute_time_limit(client):
    """V4.4：可以選擇 5 分鐘的遊戲時間"""
    meta = client.get("/api/meta").get_json()
    assert 5 in meta["rules"]["time_limit_options"]
    res = client.post("/api/games", json={"players": PLAYERS, "time_limit_minutes": 5})
    assert res.status_code == 201 or res.status_code == 200
    assert res.get_json()["state"]["time_limit"] == 300


def test_task_cards_well_formed():
    """V4.5：任務卡題目修正後，每題仍是 3 個選項、答案位置與獎金不變"""
    from game.cards import TASK_CARDS
    expected = {1: (1, 300), 2: (1, 200), 3: (1, 250), 4: (0, 300), 5: (1, 200),
                6: (1, 250), 7: (1, 200), 8: (1, 300), 9: (2, 200), 10: (2, 250)}
    assert len(TASK_CARDS) == 10
    for c in TASK_CARDS:
        assert len(c["options"]) == 3
        assert (c["answer"], c["reward"]) == expected[c["id"]]
    assert "竹箕" not in "".join(o for c in TASK_CARDS for o in c["options"])


# ---------------------------------------------------------------- V5.2 品質優化
@pytest.mark.parametrize("raw", ["123", '"text"', "[]", "null", "{bad json"])
def test_create_with_non_object_body_is_400(client, raw):
    res = client.post("/api/games", data=raw, content_type="application/json")
    assert res.status_code == 400 and res.get_json()["ok"] is False


@pytest.mark.parametrize("players", [
    [{"name": {"a": 1}, "character": "rabbit"}, {"name": "b", "character": "fox"}],
    [{"name": ["x"], "character": "rabbit"}, {"name": "b", "character": "fox"}],
    ["rabbit", "fox"],
    [1, 2],
])
def test_create_rejects_malformed_players(client, players):
    res = client.post("/api/games", json={"players": players, "time_limit_minutes": 30})
    assert res.status_code == 400


def test_player_name_whitespace_normalized(client):
    res = client.post("/api/games", json={"players": [{"name": "  小\n明  ", "character": "rabbit"},
                                                      {"name": "<b>x</b>", "character": "fox"}], "time_limit_minutes": 30})
    names = [p["name"] for p in res.get_json()["state"]["players"]]
    assert names == ["小 明", "<b>x</b>"]  # 名稱原樣保存，前端一律以純文字顯示


@pytest.mark.parametrize("payload", ["str", [1, 2], 5])
def test_action_with_non_object_data_is_400(client, payload):
    s = create(client)
    res = client.post(f"/api/games/{s['id']}/action",
                      json={"action": "roll", "player": s["current"], "version": s["version"], "data": payload})
    assert res.status_code == 400
    assert res.get_json()["state"]["version"] == s["version"]  # 狀態不變


def test_action_with_non_object_body_is_400(client):
    s = create(client)
    res = client.post(f"/api/games/{s['id']}/action", data="[1]", content_type="application/json")
    assert res.status_code in (400, 409) and res.get_json()["ok"] is False  # 不再是 500
    assert res.get_json()["state"]["version"] == s["version"]


def test_gzip_compression_and_revalidation(client):
    import gzip
    h = {"Accept-Encoding": "gzip"}
    plain = client.get("/static/js/main.js").get_data()
    res = client.get("/static/js/main.js", headers=h)
    assert res.headers.get("Content-Encoding") == "gzip"
    assert "Accept-Encoding" in res.headers.get("Vary", "")
    assert gzip.decompress(res.get_data()) == plain
    etag = res.headers["ETag"]
    assert etag.startswith("W/")
    assert client.get("/static/js/main.js", headers={**h, "If-None-Match": etag}).status_code == 304
    api_res = client.get("/api/meta", headers=h)
    assert api_res.headers.get("Content-Encoding") == "gzip"
    assert client.get("/static/js/main.js").headers.get("Content-Encoding") is None  # 不支援 gzip 時原樣傳送
