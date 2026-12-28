"""Builds data/places/*.csv.gz: likely bathrooms in the cities in constants/cities.json.

Source: Overture Maps places, https://docs.overturemaps.org/guides/places. Foursquare's
records are left out because their license adds terms of its own. What remains is
CDLA-Permissive-2.0 or CC0, both fine to store and share.

  pip install pyarrow duckdb
  python scripts/places/build.py            # everything, about 20 minutes
  python scripts/places/build.py Paris Rome # check a few cities, writes nothing
"""

import csv
import gzip
import io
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
ROWS_PER_FILE = 50_000

# Overture's categories -> (our kind, who can use the bathroom, how many in an average city).
# The first match wins, so the specific kinds come before the general ones. Left out on
# purpose: places where a bathroom is unlikely (small shops, ATMs), private (offices,
# clinics) or not for strangers (schools, shelters, adult venues).
KINDS = {
    # Food and drink
    "fastfood": ("customers", 80, "fast_food_restaurant|food_court|cafeteria|hot_dog_restaurant|chicken_restaurant|burger_restaurant|doner_kebab_restaurant|sandwich_shop|bagel_shop"),
    "pub": ("customers", 50, "pub|irish_pub|gastropub"),
    "brewery": ("customers", 30, "brewery|winery|distillery|beer_garden"),
    "club": ("customers", 25, "dance_club|nightlife_venue|salsa_club"),
    "bar": ("customers", 130, r"bar|(cocktail|sake|wine|beer|sports|gay|dive|whiskey|hotel|champagne|tiki|hookah|tapas)_bar|lounge|speakeasy|bar_and_grill_restaurant"),
    "restaurant": ("customers", 230, r".*_restaurant|restaurant|steakhouse|diner|bistro|brasserie|pizzeria|pancake_house|salad_bar"),
    "dessert": ("customers", 50, "bakery|dessert_shop|ice_cream_shop|gelato_shop|donut_shop|frozen_yogurt_shop|patisserie_cake_shop|cupcake_shop"),
    "cafe": ("customers", 110, "coffee_shop|cafe|tea_room|coffee_roastery|bubble_tea_shop|internet_cafe|smoothie_juice_bar|delicatessen"),
    # On the road
    "reststop": ("public", 15, "rest_stop|rest_area|truck_stop|truck_gas_station"),
    "gas": ("customers", 110, "gas_station"),
    "convenience": ("customers", 50, "convenience_store"),
    # Shopping
    "mall": ("public", 40, "shopping_mall|shopping_center|outlet_mall"),
    "department": ("customers", 25, "department_store|superstore|warehouse_club_store"),
    "grocery": ("customers", 60, "supermarket|grocery_store|organic_grocery_store|international_grocery_store|asian_grocery_store|korean_grocery_store|mexican_grocery_store"),
    "market": ("public", 15, "public_market|farmers_market|night_market|flea_market"),
    "pharmacy": ("customers", 25, "pharmacy|drugstore"),
    "shop": ("customers", 40, "bookstore|home_improvement_store|furniture_store|sporting_goods_store|outlet_store|discount_store|outdoor_store|toy_store"),
    # Travel and stays
    "airport": ("public", 4, "airport|airport_terminal"),
    "transit": ("public", 50, "train_station|bus_station|metro_station|light_rail_and_subway_station|public_transit_facility_or_service|ferry_terminal|ferry_service"),
    "hotel": ("customers", 80, "hotel|resort|motel|inn|hostel|lodge|bed_and_breakfast"),
    "campground": ("customers", 10, "campground|rv_park"),
    # Arts and fun
    "museum": ("customers", 40, r"museum|.*_museum"),
    "cinema": ("customers", 20, "movie_theater|drive_in_theater"),
    "theater": ("customers", 25, "theatre_venue|performing_arts_venue|opera_and_ballet|comedy_club|dinner_theater|cabaret|auditorium"),
    "music": ("customers", 25, "music_venue|jazz_and_blues_venue|karaoke_venue"),
    "stadium": ("customers", 15, r"stadium_arena|.*_stadium|race_track"),
    "arcade": ("customers", 25, "arcade|bowling_alley|escape_room|pool_billiards|pool_hall|miniature_golf_course|laser_tag|go_kart_club|bingo_hall"),
    "casino": ("customers", 8, "casino"),
    "attraction": ("customers", 30, "zoo|aquarium|amusement_park|water_park|botanical_garden|petting_zoo|wildlife_sanctuary|observatory|planetarium|palace|castle|lighthouse|historic_site|monument"),
    "venue": ("customers", 20, "event_venue|exhibition_and_trade_fair_venue|convention_center|fairgrounds|festival_venue|civic_center|art_gallery"),
    # Outdoors and sport
    "beach": ("public", 12, "beach"),
    "park": ("public", 40, "park|national_park|nature_reserve|playground|marina|pier"),
    "gym": ("customers", 40, "gym|yoga_studio|pilates_studio|rock_climbing_spot"),
    "sports": ("customers", 25, "sports_complex|sport_or_fitness_facility|swimming_pool|golf_course|ice_skating_rink|tennis_court|gymnastics_center|skate_park|ski_resort"),
    "spa": ("customers", 20, "spa|day_spa|health_spa|onsen|sauna|public_bath_house"),
    # Public buildings
    "public": ("public", 40, "public_restroom"),
    "library": ("public", 35, "library|public_library"),
    "community": ("public", 20, "community_center|cultural_center|visitor_center|tourist_information_center"),
    "government": ("public", 10, "town_hall|courthouse"),
    "hospital": ("public", 12, "hospital|childrens_hospital"),
    "campus": ("public", 20, "college_university|campus_building|student_union"),
    "worship": ("public", 20, r".*place_of_worship"),
}
# Mostly tiny storefronts or plaques, so only the famous ones are worth listing.
ONLY_IF_WELL_KNOWN = {"art_gallery", "historic_site", "monument"}


def plain(text):
    """Lowercase ASCII letters and digits, for comparing names."""
    text = unicodedata.normalize("NFKD", text or "").encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", " ", text.lower().replace("'", "")).strip()


# Records whose category is right but whose name gives away that it isn't one.
NOT_REALLY = re.compile(r"\bcat scale\b|\bairlines?\b|\batm\b|\bparking\b|permanently closed", re.I)
# Clinics and doctors' offices are often filed under hospitals.
HOSPITAL = re.compile(r"hosp|h[oô]pital|medical cent|infirmary|krankenhaus|klinikum|ziekenhuis|sykehus|sjukhus|sairaala|szpital|nemocnice|bolnica|spital|больниц|госпитал|лікарн|病院|医院|醫院|병원|โรงพยาบาล|مستشفى|بیمارستان|hastane|bệnh viện|νοσοκομ|בית חולים", re.I)

# Where people travel, so these get as much as the biggest cities.
DESTINATIONS = {
    "Champaign", "Chicago", "San Francisco", "Las Vegas", "Miami", "Boston", "Seattle", "Washington", "Philadelphia",
    "New Orleans", "Nashville", "Austin", "San Diego", "Orlando", "Denver", "Atlanta", "Honolulu", "Portland", "Dallas", "Houston",
    "Paris", "Rome", "Barcelona", "Madrid", "Amsterdam", "Berlin", "Munich", "Vienna", "Prague", "Budapest", "Lisbon", "Dublin",
    "Edinburgh", "Venice", "Florence", "Milan", "Athens", "Copenhagen", "Stockholm", "Kyoto", "Osaka", "Dubai", "Toronto",
    "Vancouver", "Montreal", "Sydney", "Melbourne",
}
COLLEGE_TOWNS = set(json.loads((Path(__file__).parent / "college-towns.json").read_text()))
# What students use most, on top of everything else a college town gets.
STUDENT_KINDS = {"campus": 3, "library": 2, "bar": 1.5}
BIGGEST = 60  # cities.json is sorted by population


def quota(kind, city, position):
    """College towns and big destinations first, then the rest of the US, then everywhere else."""
    if city[0] in COLLEGE_TOWNS:
        scale = 2.5 * STUDENT_KINDS.get(kind, 1)
    elif city[0] in DESTINATIONS:
        scale = 2.5
    elif re.fullmatch("[A-Z]{2}", city[1]) and city[1] != "UK":
        scale = 0.9
    else:
        scale = 1 if position < BIGGEST else 0.45
    return math.ceil(KINDS[kind][1] * scale)


def radius(city, position):
    """How far out a city's list goes, in km."""
    return 18 if position < BIGGEST else 14 if city[4] or city[0] in DESTINATIONS else 10


def km(lat, lng, city):
    return math.hypot((lat - city[2]) * 111, (lng - city[3]) * 111 * math.cos(math.radians(city[2])))


def neighbors(cities):
    """For each city, the ones it overlaps, with how far each reaches."""
    reach = [radius(c, i) for i, c in enumerate(cities)]
    return {
        c[0]: [(o, reach[j]) for j, o in enumerate(cities) if j != i and abs(o[2] - c[2]) < 0.4 and km(o[2], o[3], c) < reach[i] + reach[j]]
        for i, c in enumerate(cities)
    }


def open_places():
    proxy = os.environ.get("HTTPS_PROXY")
    options = {"proxy_options": proxy} if proxy else {}
    if os.environ.get("SSL_CERT_FILE"):
        options["tls_ca_file_path"] = os.environ["SSL_CERT_FILE"]
    s3 = fs.S3FileSystem(anonymous=True, region="us-west-2", **options)
    path = f"overturemaps-us-west-2/release/{RELEASE}/theme=places/type=place/"
    return ds.dataset(path, filesystem=s3, format="parquet")


def city_places(places, city, position, well_known, nearby):
    name, _, lat, lng, _ = city
    radius_km = radius(city, position)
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
        if kind is None or (category in ONLY_IF_WELL_KNOWN and not famous):
            continue
        if NOT_REALLY.search(title) or (kind == "hospital" and not HOSPITAL.search(f"{title} {english}")):
            continue
        if confidence < 0.85 and not famous:
            continue
        # Show both names where the local one can't be read by everyone.
        label = title if key or not english or english == title else f"{english} ({title})"
        away = km(y, x, city)
        # Twin towns split places by whichever is closer, so each gets a full list.
        if away > radius_km or any(km(y, x, other) < min(away, reach) for other, reach in nearby):
            continue
        by_kind[kind].append((not famous, -(confidence + 0.03 * contacts - 0.02 * away), pid, label.strip()[:100], kind, street.strip()[:100], round(y, 5), round(x, 5), key))

    chosen = []
    for kind, options in by_kind.items():
        most = quota(kind, city, position)
        kept, spots = 0, set()
        for unknown, _, pid, label, kind, street, y, x, key in sorted(options):
            # The same place is often listed twice, a few meters apart.
            near = {(key, round(y * 500) + a, round(x * 500) + b) for a in (-1, 0, 1) for b in (-1, 0, 1)}
            address = (key.split(" ")[0], plain(street))
            if near & spots or (street and address in spots) or (kept >= most and unknown):
                continue
            spots |= {(key, round(y * 500), round(x * 500)), address}
            chosen.append((pid, label, kind, KINDS[kind][0], street, name, y, x))
            kept += 1
    return chosen, sum(1 for o in by_kind.values() for r in o if not r[0])


def main():
    cities = json.loads((ROOT / "constants/cities.json").read_text())
    well_known = json.loads((Path(__file__).parent / "well-known.json").read_text())
    only = set(sys.argv[1:])
    nearby = neighbors(cities)
    cities = [(i, c) for i, c in enumerate(cities) if not only or c[0] in only]
    places = open_places()

    def run(numbered):
        position, city = numbered
        # Champaign's famous spots include a few that are really in Urbana.
        famous = [n for c in [city, *(o for o, _ in nearby[city[0]])] for n in well_known.get(c[0], [])]
        for attempt in range(3):
            try:
                return city, city_places(places, city, position, famous, nearby[city[0]])
            except OSError as error:
                last = error
        raise last

    rows, seen = [], set()
    with ThreadPoolExecutor(4) as pool:
        for city, (chosen, famous) in pool.map(run, cities):
            # A place exactly between two cities would come up in both.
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
    for old in out.glob("*.csv*"):
        old.unlink()
    for i in range(0, len(rows), ROWS_PER_FILE):
        text = io.StringIO()
        writer = csv.writer(text, lineterminator="\n")
        writer.writerow(["id", "name", "kind", "access", "street", "city", "lat", "lng"])
        writer.writerows(rows[i : i + ROWS_PER_FILE])
        # No timestamp, so rebuilding the same data gives the same file.
        (out / f"{i // ROWS_PER_FILE + 1:02}.csv.gz").write_bytes(gzip.compress(text.getvalue().encode(), 9, mtime=0))
    print(f"{len(rows)} places in {len(cities)} cities")


if __name__ == "__main__":
    main()
