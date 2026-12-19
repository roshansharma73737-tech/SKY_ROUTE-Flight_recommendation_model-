"""Rule-based assistant: no LLM, no paid API.

1. Live flight questions ("cheapest flight from Ahmedabad to Delhi") are answered
   from the flightdata tables.
2. Everything else is matched against data/chatbot_qa.json using TF-IDF +
   cosine similarity (scikit-learn). Low-confidence matches fall back to
   suggested questions.
"""
import json
import re
from pathlib import Path

from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity
from sqlalchemy import text

KB_PATH = Path(__file__).resolve().parents[1] / "data" / "chatbot_qa.json"
THRESHOLD = 0.4
FLIGHT_WORDS = re.compile(r"flight|fly|ticket|fare|price|cheap|fast|quick|shortest", re.I)
FILLER = {"what", "is", "the", "a", "an", "of", "to", "do", "does", "i", "my", "me",
          "you", "your", "it", "this", "that", "are", "can", "how", "in", "on", "for", "we", "am"}
FALLBACK = "Sorry, I didn't understand that. You could try one of these:"


def clean(sentence: str) -> str:
    """Lowercase, drop filler words; keep them if nothing else is left ("how are you")."""
    tokens = re.findall(r"[a-z0-9]+", sentence.lower())
    content = [t for t in tokens if t not in FILLER]
    return " ".join(content or tokens)


class Chatbot:
    def __init__(self, path: Path = KB_PATH):
        self.entries = json.loads(Path(path).read_text(encoding="utf-8"))
        self.questions, self.owner = [], []
        for i, entry in enumerate(self.entries):
            for q in entry["questions"]:
                self.questions.append(q)
                self.owner.append(i)
        self.vectorizer = TfidfVectorizer(lowercase=True, ngram_range=(1, 2))
        self.matrix = self.vectorizer.fit_transform([clean(q) for q in self.questions])

    def _match(self, message: str):
        sims = cosine_similarity(self.vectorizer.transform([clean(message)]), self.matrix)[0]
        best = int(sims.argmax())
        return self.entries[self.owner[best]], float(sims[best]), sims

    def _suggestions(self, sims, n: int = 3):
        seen, out = set(), []
        for idx in sims.argsort()[::-1]:
            owner = self.owner[int(idx)]
            if owner not in seen:
                seen.add(owner)
                out.append(self.questions[int(idx)].capitalize() + "?")
            if len(out) == n:
                break
        return out

    @staticmethod
    def _flight_lookup(db, message: str):
        msg = message.lower()
        airports = db.execute(text("SELECT code, city FROM airports")).all()
        found = []
        for code, city in airports:
            for token in (city.lower(), code.strip().lower()):
                m = re.search(rf"\b{re.escape(token)}\b", msg)
                if m:
                    found.append((m.start(), code.strip(), city))
                    break
        found.sort()
        if len(found) < 2:
            return None
        (_, o_code, o_city), (_, d_code, d_city) = found[0], found[1]
        order = "duration_minutes" if re.search(r"fast|quick|shortest", msg) else "current_price"
        rows = db.execute(text(f"""
            SELECT f.flight_number, al.name, (f.departure_time AT TIME ZONE 'Asia/Kolkata') AS departure_time, f.duration_minutes, f.current_price
            FROM flights f
            JOIN airlines al ON al.id = f.airline_id
            JOIN airports ao ON ao.id = f.origin_id
            JOIN airports ad ON ad.id = f.destination_id
            WHERE ao.code = :o AND ad.code = :d AND f.is_active
              AND f.departure_time > now()
            ORDER BY f.{order} LIMIT 3"""), {"o": o_code, "d": d_code}).all()
        label = "fastest" if order == "duration_minutes" else "cheapest"
        if not rows:
            return f"I couldn't find upcoming flights from {o_city} to {d_city}."
        lines = [f"Top {label} flights from {o_city} to {d_city}:"]
        for num, airline, dep, mins, price in rows:
            lines.append(f"{num} ({airline}) - {dep:%d %b %H:%M}, {mins // 60}h {mins % 60}m, Rs {price:,.0f}")
        return "\n".join(lines)

    def ask(self, message: str, db=None) -> dict:
        message = (message or "").strip()[:300]
        if not message:
            return {"reply": "Please type a question.", "intent": "empty", "confidence": 0.0, "suggestions": []}
        if db is not None and FLIGHT_WORDS.search(message):
            reply = self._flight_lookup(db, message)
            if reply:
                return {"reply": reply, "intent": "live_flight_lookup", "confidence": 1.0, "suggestions": []}
        entry, score, sims = self._match(message)
        if score >= THRESHOLD:
            return {"reply": entry["answer"], "intent": entry["id"], "confidence": round(score, 2), "suggestions": []}
        return {"reply": FALLBACK, "intent": "fallback", "confidence": round(score, 2),
                "suggestions": self._suggestions(sims)}


chatbot = Chatbot()