"""JSON API：前端透過這些端點建立遊戲、送出操作並同步狀態。"""

from flask import Blueprint, jsonify, request

from . import engine
from .board_data import BOARD, BOARD_COLS, BOARD_ROWS, tile_grid_position
from .cards import EVENT_CARDS, TASK_CARDS
from .characters import CHARACTERS
from .engine import GameError, StaleStateError, event_card_public
from .sessions import store

api = Blueprint("api", __name__, url_prefix="/api")

ALLOWED_TIME_LIMITS = (5, 10, 20, 30, 40)  # V4.4：新增 5 分鐘快速局


def _json_body():
    """讀取 JSON 請求本文；格式錯誤或不是物件時一律視為空物件（避免 500）。"""
    data = request.get_json(silent=True)
    return data if isinstance(data, dict) else {}


def _error(message, status=400, game=None):
    body = {"ok": False, "error": message}
    if game is not None:
        body["state"] = game.to_dict()
    return jsonify(body), status


@api.get("/health")
def health():
    return jsonify({"ok": True})


@api.get("/meta")
def meta():
    board = []
    for t in BOARD:
        row, col = tile_grid_position(t["index"])
        board.append({**t, "row": row, "col": col})
    return jsonify({
        "ok": True,
        "board": board,
        "board_size": {"cols": BOARD_COLS, "rows": BOARD_ROWS},
        "characters": CHARACTERS,
        "event_cards": [event_card_public(c) for c in EVENT_CARDS],
        "task_titles": {c["id"]: c["title"] for c in TASK_CARDS},
        "rules": {
            "start_cash": engine.START_CASH,
            "seat_bonus": engine.SEAT_BONUS,
            "seat_bonus_by_count": {str(k): v for k, v in engine.SEAT_BONUS_BY_COUNT.items()},
            "pass_start_bonus": engine.PASS_START_BONUS,
            "laps_to_finish": engine.LAPS_TO_FINISH,
            "default_time_limit_minutes": engine.DEFAULT_TIME_LIMIT // 60,
            "time_limit_options": list(ALLOWED_TIME_LIMITS),
            "min_players": engine.MIN_PLAYERS,
            "max_players": engine.MAX_PLAYERS,
        },
    })


@api.post("/games")
def create_game():
    data = _json_body()
    players = data.get("players")
    minutes = data.get("time_limit_minutes", engine.DEFAULT_TIME_LIMIT // 60)
    try:
        minutes = int(minutes)
    except (TypeError, ValueError):
        return _error("遊戲時間設定不正確")
    if minutes not in ALLOWED_TIME_LIMITS:
        return _error("遊戲時間設定不正確")
    seed = data.get("seed")
    if seed is not None and not isinstance(seed, int):
        seed = None
    try:
        players = [dict(p) for p in players] if isinstance(players, list) and all(isinstance(p, dict) for p in players) else None
        game = store.create(players, minutes * 60, seed=seed)
    except (GameError, TypeError, ValueError) as exc:
        return _error(str(exc) if isinstance(exc, GameError) else "玩家資料不正確")
    return jsonify({"ok": True, "state": game.to_dict()}), 201


@api.get("/games/<game_id>")
def get_game(game_id):
    game, lock = store.get(game_id)
    if game is None:
        return _error("找不到這場遊戲，可能已過期，請重新開始", 404)
    with lock:
        game.events = []
        return jsonify({"ok": True, "state": game.to_dict()})


@api.post("/games/<game_id>/action")
def game_action(game_id):
    game, lock = store.get(game_id)
    if game is None:
        return _error("找不到這場遊戲，可能已過期，請重新開始", 404)
    data = _json_body()
    with lock:
        try:
            payload = data.get("data")
            if payload is not None and not isinstance(payload, dict):
                raise ValueError("data must be an object")
            game.act(data.get("action"), data.get("player"), data.get("version"), payload)
        except StaleStateError as exc:
            game.events = []
            return _error(str(exc), exc.status, game)
        except GameError as exc:
            game.events = []
            return _error(str(exc), exc.status, game)
        except (TypeError, ValueError):
            game.events = []
            return _error("操作資料格式不正確", 400, game)
        return jsonify({"ok": True, "state": game.to_dict()})


@api.post("/games/<game_id>/restart")
def restart_game(game_id):
    game, lock = store.get(game_id)
    if game is None:
        return _error("找不到這場遊戲，可能已過期，請重新開始", 404)
    data = _json_body()
    with lock:
        if game.phase != "game_over" and not data.get("force"):
            return _error("遊戲尚未結束，無法重新開始", 400, game)
        game.restart()
        return jsonify({"ok": True, "state": game.to_dict()})
