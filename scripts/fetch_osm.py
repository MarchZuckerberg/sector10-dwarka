#!/usr/bin/env python3
"""
Fetch OpenStreetMap data for Sector 10 Dwarka, New Delhi via Overpass API
and emit local-meter JSON datasets for the Three.js 1:1 3D replica:
  - src/data/osm_data.json
  - src/data/landmarks.json

Coordinate convention (Three.js right-handed Y-up):
  +x = East  (meters from origin)
  +z = South (meters from origin; North is -z)
  +y = Up    (meters)
"""

from __future__ import annotations

import json
import math
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

# Default verified bbox covering Sector 10 Dwarka (OSM relation 2824764 + buffer)
# Relation 2824764 bbox: [28.5771509, 28.5914756, 77.0499164, 77.0654739]
DEFAULT_ORIGIN_LAT = 28.5843113
DEFAULT_ORIGIN_LON = 77.0576933
DEFAULT_BBOX = {
    "south": 28.5770,
    "north": 28.5918,
    "west": 77.0495,
    "east": 77.0660,
}

OVERPASS_MIRRORS = [
    "https://overpass-api.de/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
    "https://lz4.overpass-api.de/api/interpreter",
    "https://overpass.private.coffee/api/interpreter",
]

NOMINATIM_URL = "https://nominatim.openstreetmap.org/search"
USER_AGENT = "Sector10Dwarka3D/1.0 (https://github.com/sector10-dwarka-3d)"

ROOT_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT_DIR / "src" / "data"
OSM_OUT = DATA_DIR / "osm_data.json"
LANDMARKS_OUT = DATA_DIR / "landmarks.json"

# Road width heuristics in meters by OSM highway classification
HIGHWAY_WIDTH_DEFAULTS = {
    "motorway": 24.0,
    "trunk": 20.0,
    "primary": 18.0,
    "primary_link": 10.0,
    "secondary": 14.0,
    "secondary_link": 8.0,
    "tertiary": 11.0,
    "tertiary_link": 7.0,
    "residential": 7.5,
    "unclassified": 7.0,
    "living_street": 5.5,
    "service": 4.5,
    "pedestrian": 4.0,
    "footway": 2.2,
    "path": 1.8,
    "cycleway": 2.0,
    "steps": 2.5,
    "track": 3.5,
}

HIGHWAY_LANE_DEFAULTS = {
    "motorway": 6,
    "trunk": 6,
    "primary": 4,
    "secondary": 4,
    "tertiary": 2,
    "residential": 2,
    "unclassified": 2,
    "living_street": 1,
    "service": 1,
}

# Average floor-to-floor heights in meters by building type
BUILDING_LEVEL_HEIGHT = {
    "apartments": 3.1,
    "residential": 3.0,
    "commercial": 3.8,
    "retail": 4.0,
    "mall": 4.8,
    "office": 3.6,
    "school": 3.6,
    "college": 3.8,
    "university": 3.8,
    "hospital": 3.8,
    "temple": 4.5,
    "place_of_worship": 4.5,
    "train_station": 5.0,
    "transportation": 5.0,
    "public": 3.8,
    "civic": 3.8,
    "hotel": 3.4,
    "warehouse": 5.5,
    "industrial": 5.0,
    "roof": 3.5,
    "shed": 2.8,
    "garage": 2.8,
    "kiosk": 3.0,
    "yes": 3.2,
}

BUILDING_DEFAULT_LEVELS = {
    "apartments": 8,
    "residential": 4,
    "commercial": 4,
    "retail": 3,
    "mall": 4,
    "office": 5,
    "school": 3,
    "college": 4,
    "hospital": 4,
    "temple": 2,
    "place_of_worship": 2,
    "train_station": 2,
    "transportation": 2,
    "hotel": 5,
    "kiosk": 1,
    "shed": 1,
    "garage": 1,
    "roof": 1,
    "yes": 3,
}


def r1(val: float) -> float:
    return round(val, 1)


def verify_bbox_with_nominatim() -> tuple[dict[str, float], float, float]:
    """Verify Sector 10 Dwarka boundary using Nominatim, falling back to DEFAULT_BBOX."""
    params = urllib.parse.urlencode(
        {"format": "json", "limit": "5", "q": "Sector 10 Dwarka"}
    )
    url = f"{NOMINATIM_URL}?{params}"
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            results = json.loads(resp.read().decode("utf-8"))
        for item in results:
            if item.get("osm_type") == "relation" and "Sector 10" in item.get("display_name", ""):
                s, n, w, e = map(float, item["boundingbox"])
                # Small margin so border arterial roads & station concourse are cleanly inside
                bbox = {
                    "south": round(s - 0.0004, 5),
                    "north": round(n + 0.0004, 5),
                    "west": round(w - 0.0004, 5),
                    "east": round(e + 0.0004, 5),
                }
                lat0 = float(item["lat"])
                lon0 = float(item["lon"])
                print(
                    f"[Nominatim] Verified relation {item.get('osm_id')}: "
                    f"bbox={bbox}, origin=({lat0:.6f}, {lon0:.6f})"
                )
                return bbox, lat0, lon0
    except Exception as exc:
        print(f"[Nominatim] Lookup failed ({exc}); using verified default bbox.")
    return dict(DEFAULT_BBOX), DEFAULT_ORIGIN_LAT, DEFAULT_ORIGIN_LON


def make_projector(origin_lat: float, origin_lon: float):
    cos_lat = math.cos(math.radians(origin_lat))
    m_per_deg_lat = 111320.0
    m_per_deg_lon = 111320.0 * cos_lat

    def project(lat: float, lon: float) -> list[float]:
        x = (lon - origin_lon) * m_per_deg_lon
        z = -(lat - origin_lat) * m_per_deg_lat
        return [r1(x), r1(z)]

    return project, m_per_deg_lat, m_per_deg_lon


def build_overpass_query(bbox: dict[str, float]) -> str:
    b = f"{bbox['south']},{bbox['west']},{bbox['north']},{bbox['east']}"
    return f"""
[out:json][timeout:60];
(
  // Roads & footpaths
  way["highway"]({b});

  // Metro tracks, viaducts, stations & platforms
  way["railway"~"^(subway|light_rail|rail|platform)$"]({b});
  way["public_transport"~"^(platform|station)$"]["subway"="yes"]({b});
  way["public_transport"="station"]({b});
  node["railway"~"^(station|halt|subway_entrance)$"]({b});
  node["station"="subway"]({b});
  relation["railway"~"^(station|subway)$"]({b});

  // Buildings
  way["building"]({b});
  relation["building"]({b});

  // Parks, green spaces, recreation, schools, parking, worship grounds
  way["leisure"~"^(park|pitch|playground|garden|recreation_ground|fitness_centre|sports_centre|track)$"]({b});
  relation["leisure"~"^(park|pitch|playground|garden|recreation_ground)$"]({b});
  way["landuse"~"^(grass|recreation_ground|forest|meadow|greenfield|cemetery|religious)$"]({b});
  relation["landuse"~"^(grass|recreation_ground|forest|meadow|greenfield)$"]({b});
  way["amenity"~"^(school|college|university|parking|place_of_worship|marketplace)$"]({b});
  relation["amenity"~"^(school|college|university|parking|place_of_worship|marketplace)$"]({b});

  // Named POIs for landmark verification
  node["name"]["amenity"]({b});
  node["name"]["shop"]({b});
  node["name"]["leisure"]({b});
  node["name"]["tourism"]({b});
);
out body;
>;
out skel qt;
""".strip()


def fetch_overpass(query: str) -> dict[str, Any]:
    payload = urllib.parse.urlencode({"data": query}).encode("utf-8")
    last_err: Exception | None = None
    for attempt in range(2):
        for mirror in OVERPASS_MIRRORS:
            print(f"[Overpass] Querying {mirror} (attempt {attempt + 1})...")
            req = urllib.request.Request(
                mirror,
                data=payload,
                headers={
                    "User-Agent": USER_AGENT,
                    "Content-Type": "application/x-www-form-urlencoded",
                },
            )
            try:
                with urllib.request.urlopen(req, timeout=75) as resp:
                    data = json.loads(resp.read().decode("utf-8"))
                elems = data.get("elements", [])
                print(f"[Overpass] Received {len(elems)} elements from {mirror}.")
                if elems:
                    return data
            except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as exc:
                print(f"[Overpass] Mirror {mirror} failed: {exc}")
                last_err = exc
                time.sleep(1.5)
    raise RuntimeError(f"All Overpass mirrors failed. Last error: {last_err}")


def parse_number(raw: Any) -> float | None:
    if raw is None:
        return None
    s = str(raw).strip().lower()
    for unit in ("meters", "meter", "m", "ft", "'"):
        if s.endswith(unit):
            s = s[: -len(unit)].strip()
    s = s.replace(",", ".")
    try:
        val = float(s)
        return val if math.isfinite(val) and val > 0 else None
    except ValueError:
        return None


def polygon_centroid(pts: list[list[float]]) -> list[float]:
    if not pts:
        return [0.0, 0.0]
    ring = pts[:-1] if len(pts) > 1 and pts[0] == pts[-1] else pts
    if len(ring) < 3:
        sx = sum(p[0] for p in ring) / len(ring)
        sz = sum(p[1] for p in ring) / len(ring)
        return [r1(sx), r1(sz)]
    area2 = 0.0
    cx = 0.0
    cz = 0.0
    n = len(ring)
    for i in range(n):
        x0, z0 = ring[i]
        x1, z1 = ring[(i + 1) % n]
        cross = x0 * z1 - x1 * z0
        area2 += cross
        cx += (x0 + x1) * cross
        cz += (z0 + z1) * cross
    if abs(area2) < 1e-6:
        sx = sum(p[0] for p in ring) / len(ring)
        sz = sum(p[1] for p in ring) / len(ring)
        return [r1(sx), r1(sz)]
    return [r1(cx / (3.0 * area2)), r1(cz / (3.0 * area2))]


def polygon_area(pts: list[list[float]]) -> float:
    ring = pts[:-1] if len(pts) > 1 and pts[0] == pts[-1] else pts
    if len(ring) < 3:
        return 0.0
    area2 = 0.0
    n = len(ring)
    for i in range(n):
        x0, z0 = ring[i]
        x1, z1 = ring[(i + 1) % n]
        area2 += x0 * z1 - x1 * z0
    return abs(area2) * 0.5


def dedupe_consecutive(pts: list[list[float]]) -> list[list[float]]:
    out: list[list[float]] = []
    for p in pts:
        if not out or out[-1][0] != p[0] or out[-1][1] != p[1]:
            out.append(p)
    return out


def extract_relation_outer_ring(
    rel: dict[str, Any], ways_by_id: dict[int, dict[str, Any]], nodes_by_id: dict[int, tuple[float, float]]
) -> list[list[float]] | None:
    """Stitch outer way segments of a multipolygon relation into a single ordered node coordinate list."""
    outer_ways = [
        m["ref"]
        for m in rel.get("members", [])
        if m.get("type") == "way" and m.get("role", "outer") in ("outer", "")
    ]
    segments: list[list[int]] = []
    for wid in outer_ways:
        w = ways_by_id.get(wid)
        if w and len(w.get("nodes", [])) >= 2:
            segments.append(list(w["nodes"]))
    if not segments:
        return None

    # Stitch segments end-to-end
    ring = segments.pop(0)
    changed = True
    while segments and changed:
        changed = False
        for i, seg in enumerate(segments):
            if seg[0] == ring[-1]:
                ring.extend(seg[1:])
                segments.pop(i)
                changed = True
                break
            elif seg[-1] == ring[-1]:
                ring.extend(reversed(seg[:-1]))
                segments.pop(i)
                changed = True
                break
            elif seg[-1] == ring[0]:
                ring = seg[:-1] + ring
                segments.pop(i)
                changed = True
                break
            elif seg[0] == ring[0]:
                ring = list(reversed(seg[1:])) + ring
                segments.pop(i)
                changed = True
                break

    if len(ring) < 3:
        return None
    coords = []
    for nid in ring:
        ll = nodes_by_id.get(nid)
        if ll is not None:
            coords.append(ll)
    return coords if len(coords) >= 3 else None


def estimate_building_height(tags: dict[str, str], btype: str) -> tuple[float, int]:
    explicit_h = parse_number(tags.get("height"))
    explicit_levels = parse_number(tags.get("building:levels"))
    level_h = BUILDING_LEVEL_HEIGHT.get(btype, BUILDING_LEVEL_HEIGHT["yes"])

    if explicit_h is not None:
        levels = int(round(explicit_levels)) if explicit_levels is not None else max(1, int(round(explicit_h / level_h)))
        return r1(explicit_h), levels

    if explicit_levels is not None:
        levels = max(1, int(round(explicit_levels)))
        # Add 1.2m parapet/plinth allowance for realistic Delhi skyline
        return r1(levels * level_h + 1.2), levels

    # Infer reasonable defaults from name cues (Delhi CGHS societies, malls, schools)
    name_low = tags.get("name", "").lower()
    if any(k in name_low for k in ("cghs", "apartment", "enclave", "residency", "kunj", "vihar", "sadan", "niketan", "society", "dda")):
        levels = 8
        return r1(levels * 3.1 + 1.5), levels
    if "mall" in name_low or "pinnacle" in name_low:
        levels = 5
        return r1(levels * 4.5 + 2.0), levels
    if "plaza" in name_low or "complex" in name_low or "market" in name_low or "centre" in name_low or "center" in name_low:
        levels = 4
        return r1(levels * 3.8 + 1.2), levels
    if "school" in name_low or "public" in name_low or "academy" in name_low:
        levels = 3
        return r1(levels * 3.6 + 1.0), levels
    if "metro" in name_low or "station" in name_low:
        levels = 2
        return 14.0, levels

    levels = BUILDING_DEFAULT_LEVELS.get(btype, BUILDING_DEFAULT_LEVELS["yes"])
    return r1(levels * level_h + 0.8), levels


def classify_park_kind(tags: dict[str, str]) -> str:
    name_low = tags.get("name", "").lower()
    if "ramlila" in name_low or "ram leela" in name_low:
        return "ramlila_ground"
    if tags.get("amenity") == "parking":
        return "parking"
    if tags.get("amenity") in ("school", "college", "university"):
        return "school_ground"
    if tags.get("amenity") == "place_of_worship" or tags.get("landuse") == "religious":
        return "religious_ground"
    if tags.get("amenity") == "marketplace":
        return "marketplace"
    if tags.get("leisure") in ("pitch", "sports_centre", "track", "fitness_centre"):
        return "sports"
    if tags.get("leisure") == "playground":
        return "playground"
    if tags.get("leisure") == "garden":
        return "garden"
    if tags.get("landuse") == "recreation_ground" or tags.get("leisure") == "recreation_ground":
        return "recreation_ground"
    if tags.get("leisure") == "park":
        return "park"
    if tags.get("landuse") in ("grass", "meadow", "greenfield", "forest"):
        return tags.get("landuse")
    return "park"


def process_elements(
    data: dict[str, Any],
    bbox: dict[str, float],
    origin_lat: float,
    origin_lon: float,
) -> tuple[dict[str, Any], dict[str, list[dict[str, Any]]]]:
    project, m_per_lat, m_per_lon = make_projector(origin_lat, origin_lon)

    nodes_by_id: dict[int, tuple[float, float]] = {}
    ways_by_id: dict[int, dict[str, Any]] = {}
    raw_nodes: list[dict[str, Any]] = []
    raw_ways: list[dict[str, Any]] = []
    raw_rels: list[dict[str, Any]] = []

    for el in data.get("elements", []):
        t = el.get("type")
        if t == "node":
            nodes_by_id[el["id"]] = (el["lat"], el["lon"])
            if "tags" in el:
                raw_nodes.append(el)
        elif t == "way":
            ways_by_id[el["id"]] = el
            raw_ways.append(el)
        elif t == "relation":
            raw_rels.append(el)

    roads: list[dict[str, Any]] = []
    metro_tracks: list[dict[str, Any]] = []
    metro_platforms: list[dict[str, Any]] = []
    metro_stations: list[dict[str, Any]] = []
    buildings: list[dict[str, Any]] = []
    parks: list[dict[str, Any]] = []
    pois: list[dict[str, Any]] = []

    # 1. Ways
    for w in raw_ways:
        tags = w.get("tags")
        if not tags:
            continue
        node_ids = w.get("nodes", [])
        if len(node_ids) < 2:
            continue

        latlons = [nodes_by_id[nid] for nid in node_ids if nid in nodes_by_id]
        if len(latlons) < 2:
            continue
        pts = dedupe_consecutive([project(lat, lon) for lat, lon in latlons])
        if len(pts) < 2:
            continue

        wid = w["id"]
        is_closed = node_ids[0] == node_ids[-1] and len(pts) >= 4

        # Metro tracks / platforms / station buildings
        railway = tags.get("railway")
        if railway in ("subway", "light_rail", "rail"):
            bridge = tags.get("bridge") in ("yes", "viaduct")
            layer = int(parse_number(tags.get("layer")) or (1 if bridge else 0))
            metro_tracks.append(
                {
                    "id": wid,
                    "name": tags.get("name", "Delhi Metro Blue Line"),
                    "type": railway,
                    "bridge": bridge,
                    "layer": layer,
                    "gauge": tags.get("gauge", "1676"),
                    "points": pts,
                }
            )
            continue

        if railway == "platform" or (tags.get("public_transport") == "platform" and tags.get("subway") == "yes"):
            metro_platforms.append(
                {
                    "id": wid,
                    "name": tags.get("name", "Metro Platform"),
                    "closed": is_closed,
                    "points": pts,
                    "centroid": polygon_centroid(pts),
                }
            )
            continue

        if tags.get("public_transport") == "station" and not tags.get("building"):
            metro_stations.append(
                {
                    "id": wid,
                    "name": tags.get("name", "Metro Station"),
                    "kind": "station_area",
                    "points": pts,
                    "centroid": polygon_centroid(pts),
                }
            )

        # Roads
        highway = tags.get("highway")
        if highway and highway not in ("proposed", "construction"):
            lanes_parsed = parse_number(tags.get("lanes"))
            lanes = int(round(lanes_parsed)) if lanes_parsed is not None else HIGHWAY_LANE_DEFAULTS.get(highway, 1)
            width_parsed = parse_number(tags.get("width"))
            width = r1(width_parsed) if width_parsed is not None else HIGHWAY_WIDTH_DEFAULTS.get(highway, 6.0)
            entry: dict[str, Any] = {
                "id": wid,
                "type": highway,
                "width": width,
                "lanes": lanes,
                "points": pts,
            }
            if tags.get("name"):
                entry["name"] = tags["name"]
            if tags.get("surface"):
                entry["surface"] = tags["surface"]
            if tags.get("oneway") in ("yes", "1", "true", "-1"):
                entry["oneway"] = tags["oneway"]
            if tags.get("bridge") in ("yes", "viaduct"):
                entry["bridge"] = True
            roads.append(entry)

        # Buildings
        btag = tags.get("building")
        if btag and is_closed:
            height, levels = estimate_building_height(tags, btag)
            centroid = polygon_centroid(pts)
            area = r1(polygon_area(pts))
            if area < 4.0:
                continue
            b_entry: dict[str, Any] = {
                "id": wid,
                "type": btag,
                "height": height,
                "levels": levels,
                "area": area,
                "centroid": centroid,
                "points": pts,
            }
            if tags.get("name"):
                b_entry["name"] = tags["name"]
            if tags.get("amenity"):
                b_entry["amenity"] = tags["amenity"]
            if tags.get("shop"):
                b_entry["shop"] = tags["shop"]
            if tags.get("building:colour"):
                b_entry["color"] = tags["building:colour"]
            buildings.append(b_entry)

            # Also record metro station footprint in metro.stations if applicable
            name_low = tags.get("name", "").lower()
            if (
                btag == "train_station"
                or tags.get("public_transport") == "station"
                or tags.get("railway") == "station"
                or ("metro" in name_low and "station" in name_low and "apartment" not in name_low and "view" not in name_low)
            ):
                metro_stations.append(
                    {
                        "id": wid,
                        "name": tags.get("name", "Metro Station"),
                        "kind": "station_building",
                        "height": height,
                        "points": pts,
                        "centroid": centroid,
                    }
                )
            continue

        # Parks / green / recreation / school / parking / worship grounds
        if is_closed and (
            tags.get("leisure") in ("park", "pitch", "playground", "garden", "recreation_ground", "sports_centre", "track", "fitness_centre")
            or tags.get("landuse") in ("grass", "recreation_ground", "forest", "meadow", "greenfield", "cemetery", "religious")
            or tags.get("amenity") in ("school", "college", "university", "parking", "place_of_worship", "marketplace")
        ):
            area = r1(polygon_area(pts))
            if area < 25.0:
                continue
            p_entry: dict[str, Any] = {
                "id": wid,
                "kind": classify_park_kind(tags),
                "area": area,
                "centroid": polygon_centroid(pts),
                "points": pts,
            }
            if tags.get("name"):
                p_entry["name"] = tags["name"]
            if tags.get("surface"):
                p_entry["surface"] = tags["surface"]
            parks.append(p_entry)

    # 2. Multipolygon relations (large buildings, societies, parks)
    for rel in raw_rels:
        tags = rel.get("tags")
        if not tags:
            continue
        rid = rel["id"]
        if tags.get("building"):
            latlons = extract_relation_outer_ring(rel, ways_by_id, nodes_by_id)
            if latlons and len(latlons) >= 3:
                pts = dedupe_consecutive([project(lat, lon) for lat, lon in latlons])
                if pts and pts[0] != pts[-1]:
                    pts.append(pts[0])
                area = r1(polygon_area(pts))
                if len(pts) >= 4 and area >= 10.0:
                    height, levels = estimate_building_height(tags, tags["building"])
                    b_entry = {
                        "id": rid,
                        "type": tags["building"],
                        "height": height,
                        "levels": levels,
                        "area": area,
                        "centroid": polygon_centroid(pts),
                        "points": pts,
                    }
                    if tags.get("name"):
                        b_entry["name"] = tags["name"]
                    if tags.get("amenity"):
                        b_entry["amenity"] = tags["amenity"]
                    if tags.get("shop"):
                        b_entry["shop"] = tags["shop"]
                    buildings.append(b_entry)
        elif (
            tags.get("leisure") in ("park", "pitch", "playground", "garden", "recreation_ground")
            or tags.get("landuse") in ("grass", "recreation_ground", "forest", "meadow", "greenfield")
            or tags.get("amenity") in ("school", "college", "university", "parking", "place_of_worship", "marketplace")
        ):
            latlons = extract_relation_outer_ring(rel, ways_by_id, nodes_by_id)
            if latlons and len(latlons) >= 3:
                pts = dedupe_consecutive([project(lat, lon) for lat, lon in latlons])
                if pts and pts[0] != pts[-1]:
                    pts.append(pts[0])
                area = r1(polygon_area(pts))
                if len(pts) >= 4 and area >= 25.0:
                    p_entry = {
                        "id": rid,
                        "kind": classify_park_kind(tags),
                        "area": area,
                        "centroid": polygon_centroid(pts),
                        "points": pts,
                    }
                    if tags.get("name"):
                        p_entry["name"] = tags["name"]
                    parks.append(p_entry)

    # 3. Nodes: metro stations/entrances & POIs
    for n in raw_nodes:
        tags = n.get("tags", {})
        pos = project(n["lat"], n["lon"])
        railway = tags.get("railway")
        if railway in ("station", "halt", "subway_entrance") or tags.get("station") == "subway":
            metro_stations.append(
                {
                    "id": n["id"],
                    "name": tags.get("name", "Metro Entrance" if railway == "subway_entrance" else "Metro Station"),
                    "kind": "entrance" if railway == "subway_entrance" else "station_node",
                    "pos": pos,
                    "centroid": pos,
                }
            )
        name = tags.get("name")
        if name:
            poi_type = (
                tags.get("amenity")
                or tags.get("shop")
                or tags.get("leisure")
                or tags.get("tourism")
                or railway
            )
            if poi_type:
                pois.append(
                    {
                        "id": n["id"],
                        "name": name,
                        "type": poi_type,
                        "pos": pos,
                    }
                )

    # Deduplicate overlapping station entries by id
    seen_st = set()
    uniq_stations = []
    for st in metro_stations:
        if st["id"] not in seen_st:
            seen_st.add(st["id"])
            uniq_stations.append(st)

    # Compute exact bounding box in local meters
    sw = project(bbox["south"], bbox["west"])
    ne = project(bbox["north"], bbox["east"])
    width_m = r1(abs(ne[0] - sw[0]))
    depth_m = r1(abs(sw[1] - ne[1]))

    osm_data = {
        "meta": {
            "name": "Sector 10 Dwarka, New Delhi",
            "pincode": "110075",
            "source": "OpenStreetMap Overpass API",
            "fetchedAt": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            "origin": {"lat": round(origin_lat, 7), "lon": round(origin_lon, 7)},
            "bbox": bbox,
            "boundsMeters": {
                "minX": sw[0],
                "maxX": ne[0],
                "minZ": ne[1],
                "maxZ": sw[1],
                "width": width_m,
                "depth": depth_m,
            },
            "coordinateSystem": "+x East, +z South (North is -z), +y Up, meters",
            "counts": {
                "roads": len(roads),
                "buildings": len(buildings),
                "parks": len(parks),
                "metroTracks": len(metro_tracks),
                "metroPlatforms": len(metro_platforms),
                "metroStations": len(uniq_stations),
                "pois": len(pois),
            },
        },
        "roads": roads,
        "metro": {
            "tracks": metro_tracks,
            "platforms": metro_platforms,
            "stations": uniq_stations,
        },
        "buildings": buildings,
        "parks": parks,
        "pois": pois,
    }

    return osm_data, {
        "metro_stations": uniq_stations,
        "buildings": buildings,
        "parks": parks,
        "roads": roads,
        "pois": pois,
    }


def find_first_by_keywords(items: list[dict[str, Any]], keywords: tuple[str, ...]) -> dict[str, Any] | None:
    for item in items:
        name = item.get("name", "").lower()
        if name and all(k in name for k in keywords):
            return item
    for item in items:
        name = item.get("name", "").lower()
        if name and any(k in name for k in keywords):
            return item
    return None


def in_bounds(xz: list[float] | None, bounds: dict[str, float], pad: float = 10.0) -> bool:
    if not xz or len(xz) < 2:
        return False
    x, z = xz[0], xz[1]
    return (bounds["minX"] - pad) <= x <= (bounds["maxX"] + pad) and (bounds["minZ"] - pad) <= z <= (bounds["maxZ"] + pad)


def build_landmarks(osm_data: dict[str, Any]) -> list[dict[str, Any]]:
    """Build named camera presets anchored to real extracted [x, z] coordinates.
    Schema matches app-shell contract: { id, name, description, camera: [x,y,z], target: [x,y,z], mode }.
    """
    bounds = osm_data["meta"]["boundsMeters"]
    buildings = osm_data["buildings"]
    parks = osm_data["parks"]
    roads = osm_data["roads"]
    stations = osm_data["metro"]["stations"]
    pois = osm_data["pois"]

    # 1. Dwarka Sector 10 Metro Station
    metro_node = next(
        (s for s in stations if "10" in s.get("name", "") and s.get("kind") in ("station_building", "station_area", "station_node")),
        None,
    )
    if metro_node is None and stations:
        metro_node = next((s for s in stations if in_bounds(s.get("centroid"), bounds)), stations[0])
    metro_xz = metro_node["centroid"] if metro_node else [-18.9, 362.2]

    # 2. Central Market (Sector 10 Market — verified Nominatim way 209304270: 28.5901176, 77.0570468)
    origin = osm_data["meta"]["origin"]
    project, _, _ = make_projector(origin["lat"], origin["lon"])
    market_sec10 = next(
        (x for x in (parks + buildings + pois) if "sector 10" in x.get("name", "").lower() and "market" in x.get("name", "").lower()),
        None,
    )
    if market_sec10:
        market_xz = market_sec10.get("centroid") or market_sec10.get("pos")
        market_desc = f"{market_sec10['name']} — commercial plazas, eateries, and banks."
    else:
        market_xz = project(28.5901176, 77.0570468)
        market_desc = "Sector 10 Main Market (Central Market) — plazas, eateries, and banks."

    # 3. Golok Dham Temple (POI)
    golok = next((p for p in pois if "golok" in p.get("name", "").lower()), None)
    golok_xz = golok["pos"] if golok else None

    # 4. Sports Complex / Park (prefer in-bounds named park/sports complex)
    park_candidates = [p for p in parks if in_bounds(p.get("centroid"), bounds) and p.get("area", 0) > 1000]
    sports_park = next((p for p in park_candidates if "sports complex" in p.get("name", "").lower()), None)
    if sports_park is None:
        sports_park = next((p for p in park_candidates if "ramlila" in p.get("name", "").lower()), None)
    if sports_park is None:
        sports_park = max(
            [p for p in park_candidates if p.get("kind") in ("park", "recreation_ground", "sports")],
            key=lambda p: p.get("area", 0),
            default=None,
        )
    park_xz = sports_park["centroid"] if sports_park else [120.0, 220.0]
    park_name = sports_park.get("name", "Sector 10 Park") if sports_park else "Sector 10 Park"

    # 5. CGHS Residential Row (in-bounds tall named apartment block)
    cghs = max(
        [
            b
            for b in buildings
            if in_bounds(b.get("centroid"), bounds)
            and b.get("name")
            and (
                b.get("type") == "apartments"
                or any(k in b.get("name", "").lower() for k in ("cghs", "apartment", "enclave", "residency", "society", "kunj"))
            )
            and b.get("area", 0) > 150
        ],
        key=lambda b: b.get("height", 0),
        default=None,
    )
    if cghs is None:
        cghs = max(
            [b for b in buildings if in_bounds(b.get("centroid"), bounds)],
            key=lambda b: (b.get("height", 0), b.get("area", 0)),
            default=None,
        )
    cghs_xz = cghs["centroid"] if cghs else [180.0, -140.0]
    cghs_label = cghs.get("name", "CGHS Residential Row") if cghs else "CGHS Residential Row"

    # 6. Tree-Lined Avenue (in-bounds named primary/secondary road)
    avenue = next(
        (
            r
            for r in roads
            if r.get("name")
            and r.get("type") in ("primary", "secondary")
            and len(r.get("points", [])) >= 4
            and in_bounds(r["points"][len(r["points"]) // 2], bounds)
        ),
        None,
    )
    if avenue:
        mid_pt = avenue["points"][len(avenue["points"]) // 2]
        avenue_xz = [mid_pt[0], mid_pt[1]]
        avenue_name = avenue["name"]
    else:
        avenue_xz = [0.0, 0.0]
        avenue_name = "Tree-Lined Avenue"

    # 7. ITC Welcomhotel / Pinnacle Mall context
    hotel = next((p for p in pois if "welcomhotel" in p.get("name", "").lower() or "pinnacle" in p.get("name", "").lower()), None)
    hotel_xz = hotel["pos"] if hotel else None

    # 8. School Campus (Venkteshwara or largest in-bounds school)
    school = max(
        [p for p in parks if p.get("kind") == "school_ground" and in_bounds(p.get("centroid"), bounds)],
        key=lambda p: p.get("area", 0),
        default=None,
    )
    school_xz = school["centroid"] if school else None

    landmarks: list[dict[str, Any]] = [
        {
            "id": "aerial-overview",
            "name": "Aerial Overview",
            "description": "Full Sector 10 Dwarka skyline, grid avenues, CGHS blocks, and Blue Line viaduct.",
            "target": [0.0, 12.0, 0.0],
            "camera": [640.0, 480.0, 780.0],
            "mode": "orbit",
        },
        {
            "id": "metro-station",
            "name": "Dwarka Sec-10 Metro",
            "description": "Elevated Blue Line viaduct, curved steel truss roof, and Dwarka Sector 10 station.",
            "target": [metro_xz[0], 11.0, metro_xz[1]],
            "camera": [r1(metro_xz[0] + 135.0), 54.0, r1(metro_xz[1] + 155.0)],
            "mode": "orbit",
        },
        {
            "id": "central-market",
            "name": "Central Market",
            "description": market_desc,
            "target": [market_xz[0], 8.0, market_xz[1]],
            "camera": [r1(market_xz[0] + 125.0), 48.0, r1(market_xz[1] + 145.0)],
            "mode": "orbit",
        },
        {
            "id": "cghs-row",
            "name": "CGHS Apartments",
            "description": f"{cghs_label} — typical 7–10 story mid-rise residential society.",
            "target": [cghs_xz[0], 16.0, cghs_xz[1]],
            "camera": [r1(cghs_xz[0] + 140.0), 62.0, r1(cghs_xz[1] + 155.0)],
            "mode": "orbit",
        },
        {
            "id": "tree-avenue",
            "name": "Tree-Lined Avenue",
            "description": f"Street-level perspective along {avenue_name}.",
            "target": [avenue_xz[0], 3.5, r1(avenue_xz[1] - 40.0)],
            "camera": [r1(avenue_xz[0] + 12.0), 7.5, r1(avenue_xz[1] + 55.0)],
            "mode": "orbit",
        },
        {
            "id": "sports-park",
            "name": "Sports & Parks" if "sports" in park_name.lower() else park_name[:22],
            "description": f"{park_name} — open green recreation ground.",
            "target": [park_xz[0], 4.0, park_xz[1]],
            "camera": [r1(park_xz[0] + 170.0), 78.0, r1(park_xz[1] + 190.0)],
            "mode": "orbit",
        },
    ]

    if golok_xz and in_bounds(golok_xz, bounds):
        landmarks.append(
            {
                "id": "golok-dham",
                "name": "Golok Dham",
                "description": "Golok Dham Temple (Radha Govind Mandir) in Sector 10.",
                "target": [golok_xz[0], 9.0, golok_xz[1]],
                "camera": [r1(golok_xz[0] + 85.0), 34.0, r1(golok_xz[1] + 95.0)],
                "mode": "orbit",
            }
        )

    if hotel_xz and in_bounds(hotel_xz, bounds):
        landmarks.append(
            {
                "id": "welcomhotel",
                "name": "ITC Welcomhotel",
                "description": "Landmark hotel precinct near the Blue Line corridor.",
                "target": [hotel_xz[0], 14.0, hotel_xz[1]],
                "camera": [r1(hotel_xz[0] + 120.0), 50.0, r1(hotel_xz[1] + 135.0)],
                "mode": "orbit",
            }
        )

    if school_xz:
        landmarks.append(
            {
                "id": "school-campus",
                "name": "School Campus",
                "description": school.get("name", "Sector 10 School Grounds")[:60],
                "target": [school_xz[0], 8.0, school_xz[1]],
                "camera": [r1(school_xz[0] + 130.0), 58.0, r1(school_xz[1] + 145.0)],
                "mode": "orbit",
            }
        )

    return landmarks


def main() -> int:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    bbox, origin_lat, origin_lon = verify_bbox_with_nominatim()
    query = build_overpass_query(bbox)
    raw = fetch_overpass(query)
    osm_data, _ = process_elements(raw, bbox, origin_lat, origin_lon)
    landmarks = build_landmarks(osm_data)

    with OSM_OUT.open("w", encoding="utf-8") as f:
        json.dump(osm_data, f, separators=(",", ":"), ensure_ascii=False)

    with LANDMARKS_OUT.open("w", encoding="utf-8") as f:
        json.dump(landmarks, f, indent=2, ensure_ascii=False)

    size_kb = OSM_OUT.stat().st_size / 1024.0
    lm_kb = LANDMARKS_OUT.stat().st_size / 1024.0
    meta = osm_data["meta"]
    print("\n=== Sector 10 Dwarka OSM Export Complete ===")
    print(f"File: {OSM_OUT} ({size_kb:.1f} KB)")
    print(f"File: {LANDMARKS_OUT} ({lm_kb:.1f} KB)")
    print(f"Bounds (m): {meta['boundsMeters']['width']} x {meta['boundsMeters']['depth']} m")
    print(f"Counts: {meta['counts']}")
    print(f"Landmarks ({len(landmarks)}): {[lm['name'] for lm in landmarks]}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
