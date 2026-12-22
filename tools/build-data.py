"""Build data/colleges.json from the U.S. Department of Education's College Scorecard API.

Run: python3 tools/build-data.py
Needs about 20 calls. The shared DEMO_KEY allows only a few a day, so set SCORECARD_KEY
to a free key from https://api.data.gov/signup/ or rerun later; finished pages are kept.
"""
import json, os, time, urllib.error, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

API = "https://api.data.gov/ed/collegescorecard/v1/schools"
ON_TIME = "latest.completion.completion_rate_4yr_100nt"
SIX_YEARS = "latest.completion.completion_rate_4yr_150nt"
SIZE = "latest.student.size"
QUERY = {
    "api_key": os.environ.get("SCORECARD_KEY", "DEMO_KEY"),
    "school.degrees_awarded.predominant": 3,  # mostly bachelor's degrees
    "school.operating": 1,
    "per_page": 100,
    "fields": f"id,school.name,{SIZE},{ON_TIME},{SIX_YEARS}",
}


ROOT = Path(__file__).resolve().parent.parent
CACHE = ROOT / "tools" / ".cache"


def page(n):
    """One page of results, saved to disk so a run stopped by the rate limit picks up where it left off."""
    saved = CACHE / f"{n}.json"
    if saved.exists():
        return json.loads(saved.read_text())
    url = f"{API}?{urllib.parse.urlencode({**QUERY, 'page': n})}"
    with urllib.request.urlopen(url, timeout=40) as r:
        body = r.read()
    CACHE.mkdir(exist_ok=True)
    saved.write_bytes(body)
    return json.loads(body)


def gradbuddy_colleges():
    """Colleges GradBuddy can price a bachelor's degree at, by id."""
    req = urllib.request.Request("https://plan.gradbuddy.io/v1/colleges", headers={"User-Agent": "out-of-100-data"})
    with urllib.request.urlopen(req, timeout=40) as r:
        return {c["unit_id"]: c for c in json.load(r) if "bachelors" in c["degrees"]}


def page_or_none(n):
    try:
        return page(n)
    except urllib.error.HTTPError as e:
        if e.code != 429:
            raise
        return None


def main():
    first = page(0)
    total = first["metadata"]["total"]
    last = -(-total // 100)
    with ThreadPoolExecutor(4) as pool:
        pages = [first, *pool.map(page_or_none, range(1, last))]
    missing = pages.count(None)
    priced = gradbuddy_colleges()

    colleges = []
    for r in (r for p in pages if p for r in p["results"]):
        four, six, g = r[ON_TIME], r[SIX_YEARS], priced.get(str(r["id"]))
        # Very small colleges have rates built on a handful of students.
        if g is None or four is None or six is None or six < four or (r[SIZE] or 0) < 100:
            continue
        colleges.append({"id": r["id"], "name": g["name"], "alias": g["alias"], "city": g["city"], "state": g["state"],
                         "home": g["default_housing"] == "off_campus_with_family",
                         "onTime": round(four, 4), "sixYears": round(six, 4)})
    colleges.sort(key=lambda c: c["name"])
    out = ROOT / "data" / "colleges.json"
    out.write_text(json.dumps({"fetched": time.strftime("%Y-%m-%d"), "colleges": colleges}, separators=(",", ":"), ensure_ascii=False))
    print(f"{len(colleges)} colleges written from {last - missing} of {last} pages")
    if missing:
        print("The rate limit stopped the rest. Rerun later, or set SCORECARD_KEY.")


if __name__ == "__main__":
    main()
