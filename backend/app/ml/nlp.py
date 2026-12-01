import re
from collections import Counter


CATEGORIES = {
    "job_loss": ("job loss", "unemployed", "work stopped", "salary", "business closed", "closure"),
    "medical": ("medical", "hospital", "health", "sickness", "emergency"),
    "cash_flow": ("cash flow", "money", "payment", "cannot pay", "cannot make", "shortage"),
    "dispute": ("dispute", "wrong", "incorrect", "refuse", "not liable"),
}

STOPWORDS = {"the", "a", "an", "and", "or", "is", "at", "to", "of", "for", "in", "on", "with", "i", "my", "me", "this", "that", "not", "have", "has"}


def detect_language(text: str) -> dict:
    if not text:
        return {"language": "unknown", "confidence": 0.0}
    devanagari = sum("\u0900" <= char <= "\u097f" for char in text)
    latin = sum(char.isascii() and char.isalpha() for char in text)
    total = devanagari + latin
    if total == 0:
        return {"language": "unknown", "confidence": 0.0}
    if devanagari >= latin:
        return {"language": "Hindi", "confidence": round(devanagari / total, 3)}
    return {"language": "English", "confidence": round(latin / total, 3)}


def clean_borrower_text(text: str) -> str:
    if not isinstance(text, str):
        return ""
    return re.sub(r"\s+", " ", text.strip())


def classify_borrower_note(text: str) -> dict:
    cleaned = clean_borrower_text(text)
    lowered = cleaned.lower()
    category_scores = {}
    for category, keywords in CATEGORIES.items():
        category_scores[category] = sum(lowered.count(keyword) for keyword in keywords)

    maximum = max(category_scores.values(), default=0)
    category = max(category_scores, key=category_scores.get) if maximum > 0 else "other"
    confidence = 0.0 if maximum == 0 else min(maximum / max(sum(category_scores.values()), 1), 1.0)

    words = re.findall(r"[A-Za-z][A-Za-z'-]{2,}", cleaned.lower())
    keywords = [word for word, _ in Counter(word for word in words if word not in STOPWORDS).most_common(8)]
    language = detect_language(cleaned)
    return {
        "category": category,
        "confidence": round(confidence, 3),
        "language": language,
        "keywords": keywords,
        "topics": keywords[:3],
        "cleaned_text": cleaned,
        "transcription": {"status": "not_configured", "provider": None, "text": None},
    }
