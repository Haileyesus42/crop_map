#!/usr/bin/env python3
"""Pulls Sentinel-1 VV/VH backscatter + VH-VV ratio series for a set of fields and
loads them into field_index_series. Sentinel-1 is radar, so unlike s2_series.py
there's no cloud masking — this is the data source the anomaly engine's flood
detection falls back to when optical (S2) history is stale/cloud-gapped.

Can be run standalone, or imported and driven by run_all.py. All GEE specifics
live in backend/gee_backend.py — this script only talks to the SatelliteBackend
interface (backend/base.py).

Usage:
    python s1_series.py --start 2024-01-01 --end 2024-12-31 [--fields FLD-000001 ...]
"""
from __future__ import annotations

import argparse
import sys
from pathlib import Path
from typing import Optional, Sequence

from backend.gee_backend import GEEBackend
from common import DEFAULT_FIELDS_GEOJSON, default_db_path, load_field_features, open_db
from load_db import upsert_observations


def run(
    start: str,
    end: str,
    db_path: Path,
    geojson_path: Path = DEFAULT_FIELDS_GEOJSON,
    field_ids: Optional[Sequence[str]] = None,
    gee_project: Optional[str] = None,
) -> int:
    fields = load_field_features(geojson_path, field_ids)
    if not fields:
        print("No fields to process (empty fields.geojson or --fields matched nothing).", file=sys.stderr)
        return 0

    backend = GEEBackend()
    backend.initialize(project=gee_project)

    def progress(msg: str) -> None:
        print(f"[S1] {msg}")

    conn = open_db(db_path)
    try:
        observations = backend.fetch_s1_series(fields, start, end, progress_cb=progress)
        n = upsert_observations(conn, observations)
    finally:
        conn.close()
    print(f"Loaded {n} Sentinel-1 observation row(s) for {len(fields)} field(s), {start}..{end}.")
    return n


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--start", required=True, help="Start date, YYYY-MM-DD (inclusive)")
    parser.add_argument("--end", required=True, help="End date, YYYY-MM-DD (exclusive)")
    parser.add_argument("--db", type=Path, default=default_db_path())
    parser.add_argument("--geojson", type=Path, default=DEFAULT_FIELDS_GEOJSON)
    parser.add_argument("--fields", nargs="*", default=None, help="Specific field IDs (default: all in fields.geojson)")
    parser.add_argument("--gee-project", default=None, help="GEE cloud project ID, if required by your account")
    args = parser.parse_args()

    try:
        run(args.start, args.end, args.db, args.geojson, args.fields, args.gee_project)
    except FileNotFoundError as exc:
        print(str(exc), file=sys.stderr)
        sys.exit(1)


if __name__ == "__main__":
    main()
