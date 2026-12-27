"""Builds data/places/*.csv: likely bathrooms in the cities in constants/cities.json.

Source: Overture Maps places, https://docs.overturemaps.org/guides/places. Foursquare's
records are left out because their license adds terms of its own. What remains is
CDLA-Permissive-2.0 or CC0, both fine to store and share.

  pip install pyarrow duckdb
  python scripts/places/build.py            # everything, about 10 minutes
  python scripts/places/build.py Paris Rome # check a few cities, writes nothing
"""

import csv
import json
import math
import os
import re
import sys
import unicodedata
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import duckdb
import pyarrow.compute as pc
import pyarrow.dataset as ds
import pyarrow.fs as fs

RELEASE = "2026-12-16.0"
ROOT = Path(__file__).parents[2]
ROWS_PER_FILE = 12_000

# Overture's categories -> (our kind, who can use the bathroom, how many in a full import).
# Kinds where a bathroom is unlikely, like small shops, are left out.
KINDS = {
    "gas": ("customers", 80, "gas_station|fueling_station|truck_stop|rest_stop|rest_area"),
    "restaurant": ("customers", 170, r".*restaurant|steakhouse|diner|bistro|brasserie|gastropub|brewery|food_court|pizzeria|deli|delicatessen"),
    "cafe": ("customers", 60, "coffee_shop|cafe|tea_room|bakery|coffee_roastery"),
    "shop": ("customers", 50, "shopping_mall|shopping_center|department_store|supermarket|grocery_store|warehouse_club_store|bookstore|public_market|farmers_market"),
    "hotel": ("customers", 40, "hotel|resort"),
    "library": ("public", 25, "library|public_library"),
    "transit": ("public", 35, "train_station|bus_station|metro_station|light_rail_and_subway_station|airport|ferry_terminal"),
    "venue": ("customers", 50, r".*museum|art_gallery|theatre_venue|performing_arts_venue|music_venue|stadium_arena|.*_stadium|movie_theater|aquarium|zoo|amusement_park|convention_center|visitor_center|tourist_information_center"),
}
GALLERY_ONLY_IF_WELL_KNOWN = {"art_gallery"}


def plain(text):
    """Lowercase ASCII letters and digits, for comparing names."""
    text = unicodedata.normalize("NFKD", text or "").encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", " ", text.lower().replace("'", "")).strip()


def open_places():
    proxy = os.environ.get("HTTPS_PROXY")
    options = {"proxy_options": proxy} if proxy else {}
    if os.environ.get("SSL_CERT_FILE"):
        options["tls_ca_file_path"] = os.environ["SSL_CERT_FILE"]
    s3 = fs.S3FileSystem(anonymous=True, region="us-west-2", **options)
    path = f"overturemaps-us-west-2/release/{RELEASE}/theme=places/type=place/"
    return ds.dataset(path, filesystem=s3, format="parquet")


def city_places(places, city, well_known):
    name, _, lat, lng, full = city
    radius_km = 14 if full else 9
    dlat = radius_km / 111
    dlng = dlat / math.cos(math.radians(lat))
    box = pc.field("bbox", "xmin"), pc.field("bbox", "ymin")
    rows = places.to_table(
        columns=["id", "names", "taxonomy", "confidence", "operating_status", "addresses", "sources", "websites", "socials", "phones", "bbox"],
        filter=(box[0] > lng - dlng) & (box[0] < lng + dlng) & (box[1] > lat - dlat) & (box[1] < lat + dlat) & (pc.field("confidence") > 0.75),
    )
    found = duckdb.connect().execute(
        """
        select id, names.primary, coalesce(names.common['en'][1], ''), taxonomy.primary, confidence, coalesce(addresses[1].freeform, ''),
          bbox.ymin, bbox.xmin,
          (coalesce(len(websites), 0) > 0)::int + (coalesce(len(socials), 0) > 0)::int + (coalesce(len(phones), 0) > 0)::int
        from rows
        where names.primary is not null and taxonomy.primary is not null
          and coalesce(operating_status, 'open') = 'open'
          and not list_contains(list_transform(sources, lambda s: s.dataset), 'Foursquare')
        """
    ).fetchall()

    wanted = {plain(n) for n in well_known}
    by_kind = {kind: [] for kind in KINDS}
    for pid, title, english, category, confidence, street, y, x, contacts in found:
        kind = next((k for k, (_, _, pattern) in KINDS.items() if re.fullmatch(pattern, category)), None)
        key = plain(title)
        famous = any(key == w or key.startswith(w + " ") for w in wanted if len(w) > 3) or key in wanted
        # A famous name in another line of business is a coincidence.
        if kind is None or (category in GALLERY_ONLY_IF_WELL_KNOWN and not famous):
            continue
        if confidence < 0.9 and not famous:
            continue
        # Show both names where the local one can't be read by everyone.
        label = title if key or not english or english == title else f"{english} ({title})"
        away = math.hypot((y - lat) * 111, (x - lng) * 111 * math.cos(math.radians(lat)))
        if away > radius_km:
            continue
        by_kind[kind].append((not famous, -(confidence + 0.03 * contacts - 0.02 * away), pid, label.strip()[:100], kind, street.strip()[:100], round(y, 5), round(x, 5), key))

    chosen = []
    for kind, options in by_kind.items():
        quota = KINDS[kind][1] if full else math.ceil(KINDS[kind][1] / 2)
        kept, spots = 0, set()
        for unknown, _, pid, label, kind, street, y, x, key in sorted(options):
            # The same place is often listed twice, a few meters apart.
            near = {(key, round(y * 500) + a, round(x * 500) + b) for a in (-1, 0, 1) for b in (-1, 0, 1)}
            address = (key.split(" ")[0], plain(street))
            if near & spots or (street and address in spots) or (kept >= quota and unknown):
                continue
            spots |= {(key, round(y * 500), round(x * 500)), address}
            chosen.append((pid, label, kind, KINDS[kind][0], street, name, y, x))
            kept += 1
    return chosen, sum(1 for o in by_kind.values() for r in o if not r[0])


def main():
    cities = json.loads((ROOT / "constants/cities.json").read_text())
    well_known = json.loads((Path(__file__).parent / "well-known.json").read_text())
    only = set(sys.argv[1:])
    cities = [c for c in cities if not only or c[0] in only]
    places = open_places()

    def run(city):
        for attempt in range(3):
            try:
                return city, city_places(places, city, well_known.get(city[0], []))
            except OSError as error:
                last = error
        raise last

    rows, seen = [], set()
    with ThreadPoolExecutor(4) as pool:
        for city, (chosen, famous) in pool.map(run, cities):
            # Neighboring cities overlap. The bigger one, which comes first, keeps the place.
            fresh = [r for r in chosen if r[0] not in seen]
            seen.update(r[0] for r in fresh)
            rows += fresh
            print(f"{city[0]}: {len(fresh)}" + (f", {famous} well known" if famous else ""), flush=True)
            if only:
                for r in fresh:
                    print("   ", r)
    if only:
        return

    out = ROOT / "data/places"
    out.mkdir(parents=True, exist_ok=True)
    for old in out.glob("*.csv"):
        old.unlink()
    for i in range(0, len(rows), ROWS_PER_FILE):
        with open(out / f"{i // ROWS_PER_FILE + 1:02}.csv", "w", newline="") as f:
            writer = csv.writer(f, lineterminator="\n")
            writer.writerow(["id", "name", "kind", "access", "street", "city", "lat", "lng"])
            writer.writerows(rows[i : i + ROWS_PER_FILE])
    print(f"{len(rows)} places in {len(cities)} cities")


if __name__ == "__main__":
    main()
