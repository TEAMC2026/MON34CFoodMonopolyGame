"""遊戲場次管理：以記憶體保存每一場遊戲，並用鎖確保同一場遊戲的操作依序執行。

注意：資料存在單一行程的記憶體中，部署時請使用單一 worker（見 README）。
"""

import threading
import time
import uuid

from .engine import Game

MAX_IDLE_SECONDS = 6 * 60 * 60
MAX_GAMES = 200


class SessionStore:
    def __init__(self):
        self._games = {}
        self._locks = {}
        self._touched = {}
        self._guard = threading.Lock()

    def create(self, players, time_limit, seed=None):
        game_id = uuid.uuid4().hex[:12]
        game = Game(players, time_limit=time_limit, seed=seed, game_id=game_id)
        with self._guard:
            self._cleanup()
            self._games[game_id] = game
            self._locks[game_id] = threading.Lock()
            self._touched[game_id] = time.time()
        return game

    def get(self, game_id):
        with self._guard:
            game = self._games.get(game_id)
            if game is not None:
                self._touched[game_id] = time.time()
            return game, self._locks.get(game_id)

    def delete(self, game_id):
        with self._guard:
            self._games.pop(game_id, None)
            self._locks.pop(game_id, None)
            self._touched.pop(game_id, None)

    def _cleanup(self):
        now = time.time()
        stale = [gid for gid, t in self._touched.items() if now - t > MAX_IDLE_SECONDS]
        if len(self._games) - len(stale) >= MAX_GAMES:
            oldest = sorted(self._touched, key=self._touched.get)
            stale += oldest[: len(self._games) - MAX_GAMES + 1]
        for gid in set(stale):
            self._games.pop(gid, None)
            self._locks.pop(gid, None)
            self._touched.pop(gid, None)


store = SessionStore()
