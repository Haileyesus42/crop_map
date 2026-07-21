#!/usr/bin/env python3
"""Upserts IndexObservation rows into field_index_series, keyed on
(field_id, obs_date, source) per the UNIQUE index in schema.sql.

Usage (as a library — this is how run_all.py uses it):
    from load_db import upsert_observations
    conn = open_db(db_path)
    n = upsert_observations(conn, observations)

Usage (standalone, e.g. to clear seed data before a real backfill):
    python load_db.py --wipe-synthetic
"""
from __future__ import annotations

import argparse
import sqlite3
import uuid
from pathlib import Path
from typing import Iterable

from backend.base import IndexObservation
from common import default_db_path, open_db

UPSERT_SQL = """
INSERT INTO field_index_series (
    id, field_id, obs_date, source, source_detail,
    ndvi, ndmi, evi, savi, vv_backscatter, vh_backscatter, vh_vv_ratio,
    cloud_frac, valid
) VALUES (
    :id, :field_id, :obs_date, :source, :source_detail,
    :ndvi, :ndmi, :evi, :savi, :vv_backscatter, :vh_backscatter, :vh_vv_ratio,
    :cloud_frac, :valid
)
ON CONFLICT(field_id, obs_date, source) DO UPDATE SET
    source_detail = excluded.source_detail,
    ndvi = excluded.ndvi,
    ndmi = excluded.ndmi,
    evi = excluded.evi,
    savi = excluded.savi,
    vv_backscatter = excluded.vv_backscatter,
    vh_backscatter = excluded.vh_backscatter,
    vh_vv_ratio = excluded.vh_vv_ratio,
    cloud_frac = excluded.cloud_frac,
    valid = excluded.valid
"""


def _row_id() -> str:
    # Distinct prefix from the seed generator's sequential IDX-0000001 scheme, so
    # real and synthetic ids can never collide even though nothing else references
    # this column (the unique key downstream code cares about is field_id+obs_date+source).
    return f"IDX-GEE-{uuid.uuid4().hex[:16]}"


def upsert_observations(
    conn: sqlite3.Connection, observations: Iterable[IndexObservation], batch_size: int = 500
) -> int:
    """Inserts or updates each observation, committing in batches so a long real-data
    pull doesn't hold one giant transaction open. Returns the number processed."""
    count = 0
    batch = []
    for obs in observations:
        batch.append({
            "id": _row_id(),
            "field_id": obs.field_id,
            "obs_date": obs.obs_date,
            "source": obs.source,
            "source_detail": obs.source_detail,
            "ndvi": obs.ndvi,
            "ndmi": obs.ndmi,
            "evi": obs.evi,
            "savi": obs.savi,
            "vv_backscatter": obs.vv_backscatter,
            "vh_backscatter": obs.vh_backscatter,
            "vh_vv_ratio": obs.vh_vv_ratio,
            "cloud_frac": obs.cloud_frac,
            "valid": 1 if obs.valid else 0,
        })
        count += 1
        if len(batch) >= batch_size:
            conn.executemany(UPSERT_SQL, batch)
            conn.commit()
            batch = []
    if batch:
        conn.executemany(UPSERT_SQL, batch)
        conn.commit()
    return count


def wipe_synthetic(conn: sqlite3.Connection) -> int:
    """Deletes every seed-generated row (source_detail = 'synthetic'), leaving any
    already-loaded real rows untouched. Run once before a real backfill so a field's
    chart doesn't mix synthetic and real history."""
    cur = conn.execute("DELETE FROM field_index_series WHERE source_detail = 'synthetic'")
    conn.commit()
    return cur.rowcount


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--db", type=Path, default=default_db_path(), help="Path to crop_map.sqlite")
    parser.add_argument("--wipe-synthetic", action="store_true", help="Delete all synthetic rows and exit")
    args = parser.parse_args()

    conn = open_db(args.db)
    try:
        if args.wipe_synthetic:
            n = wipe_synthetic(conn)
            print(f"Deleted {n} synthetic row(s) from field_index_series.")
        else:
            print(
                "Nothing to do standalone — load_db.py is normally used as a library by "
                "run_all.py. Pass --wipe-synthetic to delete seed data before a real backfill."
            )
    finally:
        conn.close()


if __name__ == "__main__":
    main()
