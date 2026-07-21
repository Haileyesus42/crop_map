#!/usr/bin/env python3
"""Exports field boundaries from the crop_map SQLite DB to a validated GeoJSON
FeatureCollection that the satellite backends consume.

Usage:
    python export_fields.py [--db PATH] [--out PATH] [--fields FLD-000001 FLD-000002 ...]
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Optional, Sequence

from shapely.geometry import mapping, shape
from shapely.validation import make_valid

from common import DEFAULT_FIELDS_GEOJSON, default_db_path, open_db


def load_field_rows(db_path: Path, field_ids: Optional[Sequence[str]] = None):
    conn = open_db(db_path)
    try:
        query = "SELECT id, kebele, area_ha, boundary_geojson FROM fields"
        params: tuple = ()
        if field_ids:
            placeholders = ",".join("?" for _ in field_ids)
            query += f" WHERE id IN ({placeholders})"
            params = tuple(field_ids)
        query += " ORDER BY id"
        return conn.execute(query, params).fetchall()
    finally:
        conn.close()


def validate_and_fix(geom_dict: dict, field_id: str):
    """Returns a valid, positive-area shapely Polygon, or None (with a warning
    printed to stderr) if the geometry can't be repaired into one."""
    try:
        geom = shape(geom_dict)
    except Exception as exc:  # malformed GeoJSON
        print(f"[warn] {field_id}: could not parse geometry ({exc}) — skipping", file=sys.stderr)
        return None

    if not geom.is_valid:
        geom = make_valid(geom)

    # make_valid() can turn a self-intersecting polygon into a GeometryCollection or
    # MultiPolygon; a field is one plot, so take the largest polygonal piece.
    if geom.geom_type not in ("Polygon", "MultiPolygon"):
        polys = [g for g in getattr(geom, "geoms", [geom]) if g.geom_type == "Polygon"]
        if not polys:
            print(f"[warn] {field_id}: no polygonal geometry survived repair — skipping", file=sys.stderr)
            return None
        geom = max(polys, key=lambda g: g.area)
    elif geom.geom_type == "MultiPolygon":
        geom = max(geom.geoms, key=lambda g: g.area)

    if geom.is_empty or geom.area <= 0:
        print(f"[warn] {field_id}: empty/degenerate geometry after repair — skipping", file=sys.stderr)
        return None
    return geom


def export_fields(db_path: Path, out_path: Path, field_ids: Optional[Sequence[str]] = None) -> int:
    rows = load_field_rows(db_path, field_ids)
    features = []
    for row in rows:
        geom_dict = json.loads(row["boundary_geojson"])
        geom = validate_and_fix(geom_dict, row["id"])
        if geom is None:
            continue
        features.append({
            "type": "Feature",
            "geometry": mapping(geom),
            "properties": {"field_id": row["id"], "kebele": row["kebele"], "area_ha": row["area_ha"]},
        })

    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps({"type": "FeatureCollection", "features": features}))
    print(f"Exported {len(features)}/{len(rows)} fields to {out_path}")
    if len(features) < len(rows):
        print(f"{len(rows) - len(features)} field(s) skipped — see warnings above.", file=sys.stderr)
    return len(features)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--db", type=Path, default=default_db_path(), help="Path to crop_map.sqlite")
    parser.add_argument("--out", type=Path, default=DEFAULT_FIELDS_GEOJSON, help="Output GeoJSON path")
    parser.add_argument("--fields", nargs="*", default=None, help="Specific field IDs to export (default: all)")
    args = parser.parse_args()

    try:
        export_fields(args.db, args.out, args.fields)
    except FileNotFoundError as exc:
        print(str(exc), file=sys.stderr)
        sys.exit(1)


if __name__ == "__main__":
    main()
