"""Builds constants/zones.json: which time zone each city in constants/cities.json is in,
and how far around it that's certain. The app needs this to say what's open in a city
the phone isn't in.

For each city it finds the largest circle, up to 60 km, where every point on land keeps
the same clock all year. Near a border that circle is small, or nothing at all, and past
it the app goes by the phone's clock only right beside the phone. Run it again after
changing the cities.

Borders come from OpenStreetMap contributors (ODbL), through timezone-boundary-builder.

  pip install timezonefinder tzdata
  python scripts/places/zones.py
"""

import json
import math
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from functools import cache
from pathlib import Path
from zoneinfo import ZoneInfo

from timezonefinder import TimezoneFinder

ROOT = Path(__file__).parents[2]
MAX_KM = 60
RING_KM = 2
finder = TimezoneFinder(in_memory=True)


@cache
def clock(zone: str) -> tuple:
    """The zone's offset every week for two years. Zones with the same answer are the same to us."""
    start = datetime(2027, 1, 1, tzinfo=timezone.utc)
    return tuple((start + timedelta(weeks=w)).astimezone(ZoneInfo(zone)).utcoffset() for w in range(104))


def certain_km(lat: float, lng: float, zone: str) -> int:
    for km in range(RING_KM, MAX_KM + 1, RING_KM):
        for step in range(48):
            angle = math.tau * step / 48
            up = km / 111.2
            across = up / math.cos(math.radians(lat))
            there = finder.timezone_at_land(lat=lat + up * math.cos(angle), lng=lng + across * math.sin(angle))
            if there and clock(there) != clock(zone):
                return km - RING_KM
    return MAX_KM


by_zone = defaultdict(list)
for name, _region, lat, lng, _rank in json.loads((ROOT / "constants/cities.json").read_text()):
    zone = finder.timezone_at(lat=lat, lng=lng)
    km = certain_km(lat, lng, zone)
    if km < 10:
        print(f"{name}: sure for only {km} km")
    by_zone[zone].append([round(lat, 2), round(lng, 2), km])

lines = [f'  "{zone}": {json.dumps(spots, separators=(",", ":"))}' for zone, spots in sorted(by_zone.items())]
(ROOT / "constants/zones.json").write_text("{\n" + ",\n".join(lines) + "\n}\n")
print(f"{sum(map(len, by_zone.values()))} cities in {len(by_zone)} time zones")
