"""可選角色：原創森林小動物美食探險家。"""

CHARACTERS = [
    {"id": "rabbit", "name": "兔兔", "animal": "兔子", "emoji": "🐰", "color": "#C9786B", "trait": "耳朵靈敏，最會找隱藏美食"},
    {"id": "squirrel", "name": "栗栗", "animal": "松鼠", "emoji": "🐿️", "color": "#B08A5A", "trait": "精打細算的小管家"},
    {"id": "bear", "name": "熊熊", "animal": "小熊", "emoji": "🐻", "color": "#7E9B83", "trait": "胃口最大，什麼都想吃"},
    {"id": "fox", "name": "狐狐", "animal": "狐狸", "emoji": "🦊", "color": "#D49A5C", "trait": "腦筋靈活的問答高手"},
    {"id": "cat", "name": "喵喵", "animal": "貓咪", "emoji": "🐱", "color": "#7F93AE", "trait": "懂得享受的老街散步家"},
]

CHARACTER_IDS = [c["id"] for c in CHARACTERS]


def get_character(cid):
    for c in CHARACTERS:
        if c["id"] == cid:
            return c
    return None
