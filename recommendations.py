"""Deterministic interest-overlap ranking for profiles in the public directory."""
from unicodedata import normalize

ALIASES = {
    "machine learning": "ml",
    "машинное обучение": "ml",
    "data science": "data science",
    "дата сайенс": "data science",
    "дататон": "дататоны",
    "datathon": "дататоны",
    "datathons": "дататоны",
    "python 3": "python",
}

MODEL_VERSION = "interest-jaccard-v1"


def topic_index(topics):
    """Map equivalent tags to an ID while preserving the original display text."""
    tags = {}
    for value in topics or []:
        if not isinstance(value, str):
            continue
        label = " ".join(normalize("NFKC", value).split())
        if not label:
            continue
        key = label.casefold().replace("ё", "е")
        tags.setdefault(ALIASES.get(key, key), label)
    return tags


def recommend(member_id, profile_topics, public_members, limit=8):
    own_tags = topic_index(profile_topics)
    items = []
    if not own_tags:
        return {"model": MODEL_VERSION, "state": "no_interests", "interests": [], "items": items}

    for candidate in public_members:
        if candidate["id"] == member_id:
            continue
        candidate_tags = topic_index(candidate.get("communication_topics"))
        shared = own_tags.keys() & candidate_tags.keys()
        if not shared:
            continue
        union = own_tags.keys() | candidate_tags.keys()
        items.append({
            "id": candidate["id"],
            "display_name": candidate["display_name"],
            "educational_group": candidate.get("educational_group"),
            "common_interests": [label for key, label in own_tags.items() if key in shared],
            "shared_count": len(shared),
            "union_count": len(union),
            "score": len(shared) / len(union),
        })

    items.sort(key=lambda item: (-item["score"], -item["shared_count"], item["display_name"].casefold(), item["id"]))
    return {"model": MODEL_VERSION, "state": "ok" if items else "no_matches",
            "interests": list(own_tags.values()), "items": items[:limit]}
