"""A small easter egg: whoever asks who Duc's girlfriend is gets her name and her photo.

The name is "Trầm Tuệ San" when the question is in Vietnamese, and "Tram Tue San" (no accents) in
any other language.

A model cannot be trusted to do this every time, so the reply checks the question itself before
it calls the model. A question matches when it is short and holds Duc's name and a word for a
girlfriend (or wife, or lover) in one of many languages. A question phrased in a way not listed
goes to the model as usual.
"""

import unicodedata

_MAX_QUESTION_CHARACTERS = 200
VIETNAMESE_ANSWER = "Trầm Tuệ San"
ANSWER = "Tram Tue San"
# marks and letters that only Vietnamese uses: đ, a dot below, a hook above, a horn (ơ, ư)
_VIETNAMESE_MARKS = ("đ", "\u0323", "\u0309", "\u031b")

# Written as people type them. Accents are dropped, so "Đức" is "duc" and "bồ" is "bo".
_NAMES = [
    "duc",
    "ducs",  # German: Ducs Freundin
    "德",
    "ドゥック",
    "ドック",
    "득",
    "дык",
    "дюк",
]
_VIETNAMESE_RELATIONSHIP_WORDS = [
    "bo",
    "nguoi yeu",
    "nguoi iu",
    "ban gai",
    "vo",
    "gau",
]
_RELATIONSHIP_WORDS = [
    # English
    "crush",
    "girlfriend",
    "girl friend",
    "gf",
    "wife",
    "lover",
    "partner",
    "sweetheart",
    "dating",
    "going out with",
    "significant other",
    "better half",
    "fiancee",
    # French, Spanish, Portuguese, German, Italian
    "copine",
    "petite amie",
    "compagne",
    "amoureuse",
    "epouse",
    "novia",
    "pareja",
    "esposa",
    "amante",
    "namorada",
    "companheira",
    "freundin",
    "partnerin",
    "geliebte",
    "fidanzata",
    "ragazza",
    "moglie",
    # Indonesian, Malay, Filipino, Turkish, Dutch, Polish, Scandinavian
    "pacar",
    "kekasih",
    "istri",
    "pasangan",
    "nobya",
    "sevgili",
    "kiz arkadas",
    "vriendin",
    "dziewczyna",
    "flickvan",
    "kaereste",
    # Chinese, Japanese, Korean
    "女朋友",
    "女友",
    "老婆",
    "对象",
    "對象",
    "爱人",
    "愛人",
    "媳妇",
    "彼女",
    "恋人",
    "戀人",
    "ガールフレンド",
    "여자친구",
    "여친",
    "애인",
    "아내",
    # Russian, Thai, Hindi, Arabic
    "девушк",
    "подруг",
    "жена",
    "любим",
    "แฟน",
    "ภรรยา",
    "गर्लफ्रेंड",
    "पत्नी",
    "صديقة",
    "حبيبة",
    "زوجة",
]


def _normalize(text: str) -> str:
    # đ has no accent to drop, so it is changed by hand
    text = text.lower().replace("đ", "d")
    text = unicodedata.normalize("NFKD", text)
    return "".join(char for char in text if not unicodedata.combining(char))


def _words(text: str) -> list[str]:
    """The text as separate words, so "duc's" holds "duc" but "reduce" does not."""
    words, current = [], []
    for char in text:
        if char.isascii() and char.isalnum():
            current.append(char)
        elif current:
            words.append("".join(current))
            current = []
    if current:
        words.append("".join(current))
    return words


def _contains(text: str, words: list[str], term: str) -> bool:
    # a Latin term is a whole word or phrase; other scripts have no spaces, so a part will do
    if not term.isascii():
        return term in text

    wanted = _words(term)
    size = len(wanted)
    return any(words[start : start + size] == wanted for start in range(len(words) - size + 1))


_NORMAL_NAMES = [_normalize(name) for name in _NAMES]
_NORMAL_RELATIONSHIP_WORDS = [_normalize(word) for word in _RELATIONSHIP_WORDS]
_NORMAL_VIETNAMESE_WORDS = [_normalize(word) for word in _VIETNAMESE_RELATIONSHIP_WORDS]


def girlfriend_answer(message: str) -> str | None:
    """The name to answer with when the message asks who Duc's girlfriend is, else None."""
    if not message or len(message) > _MAX_QUESTION_CHARACTERS:
        return None

    text = _normalize(message)
    words = _words(text)
    has_name = any(_contains(text, words, name) for name in _NORMAL_NAMES)
    if not has_name:
        return None

    has_vietnamese_word = any(_contains(text, words, word) for word in _NORMAL_VIETNAMESE_WORDS)
    has_other_word = any(_contains(text, words, word) for word in _NORMAL_RELATIONSHIP_WORDS)
    if not has_vietnamese_word and not has_other_word:
        return None

    # accents tell it is Vietnamese; typed without them, the Vietnamese words do
    marked = unicodedata.normalize("NFD", message.lower())
    is_vietnamese = has_vietnamese_word or any(mark in marked for mark in _VIETNAMESE_MARKS)
    return VIETNAMESE_ANSWER if is_vietnamese else ANSWER
