#!/usr/bin/env python3
"""Orchestrates a full (or incremental) real-satellite backfill: exports current
field boundaries, pulls Sentinel-2 + Sentinel-1 series via the configured backend,
and upserts them into field_index_series — resumably, so an interrupted run picks
up where it left off instead of re-fetching everything from GEE.

First run, to sanity-check the pipeline before committing to a full backfill
(see README.md#expected-runtime for why that matters):
    python run_all.py --fields-subset 20 --start 2024-01-01

Full historical backfill:
    python run_all.py --start 2023-01-01 --wipe-synthetic

Periodic top-up once the archive is built:
    python run_all.py --incremental
"""
from __future__ import annotations

import argparse
import json
import sys
from datetime import date, timedelta
from pathlib import Path
from typing import List, Optional

from backend.base import FieldFeature
from backend.gee_backend import GEEBackend
from common import DEFAULT_FIELDS_GEOJSON, DEFAULT_STATE_FILE, default_db_path, load_field_features, open_db
from export_fields import export_fields
from load_db import upsert_observations, wipe_synthetic

# Fields processed (and checkpointed to the state file) per step. Independent of
# GEEBackend's own internal request chunking — this is about how much work is lost
# if the process dies mid-run, not about GEE request-size limits.
FIELD_BATCH_SIZE = 50

# Even resuming from a remembered `last_incremental_end`, re-pull a trailing window:
# Sentinel-2/1 scenes for a given date can keep arriving in the archive for a few
# days after acquisition, so pulling exactly up to the last checkpoint risks
# permanently missing anything that landed late.
INCREMENTAL_LOOKBACK_DAYS = 10


def load_state(state_path: Path) -> dict:
    if state_path.exists():
        return json.loads(state_path.read_text())
    return {"runs": {}, "last_incremental_end": None}


def save_state(state_path: Path, state: dict) -> None:
    state_path.parent.mkdir(parents=True, exist_ok=True)
    state_path.write_text(json.dumps(state, indent=2))


def run_key(start: str, end: str) -> str:
    return f"{start}_{end}"


def process_source(
    label: str,
    fetch_fn,
    fields: List[FieldFeature],
    start: str,
    end: str,
    conn,
    state: dict,
    state_path: Path,
    run_state: dict,
    done_key: str,
) -> int:
    """Fetches+loads one source (S2 or S1) in field-batches, checkpointing progress
    to the state file after every batch so a crash only loses the current batch."""
    done_ids = set(run_state.get(done_key, []))
    remaining = [f for f in fields if f.field_id not in done_ids]
    if not remaining:
        print(f"[{label}] all {len(fields)} field(s) already done for {start}..{end} — skipping.")
        return 0

    total = 0
    for i in range(0, len(remaining), FIELD_BATCH_SIZE):
        batch = remaining[i:i + FIELD_BATCH_SIZE]

        def progress(msg: str, _label=label) -> None:
            print(f"[{_label}] {msg}")

        observations = fetch_fn(batch, start, end, progress_cb=progress)
        n = upsert_observations(conn, observations)
        total += n

        run_state.setdefault(done_key, []).extend(f.field_id for f in batch)
        save_state(state_path, state)
        print(
            f"[{label}] checkpoint: {len(run_state[done_key])}/{len(fields)} field(s) done "
            f"({i + len(batch)}/{len(remaining)} in this run), {n} row(s) this batch."
        )
    return total


def run_all(
    start: str,
    end: str,
    db_path: Path,
    geojson_path: Path,
    state_path: Path,
    fields_subset: Optional[int],
    gee_project: Optional[str],
    wipe_synthetic_first: bool,
) -> None:
    conn = open_db(db_path)
    try:
        if wipe_synthetic_first:
            n = wipe_synthetic(conn)
            print(f"Wiped {n} synthetic row(s) before real backfill.")

        export_fields(db_path, geojson_path)
        fields = load_field_features(geojson_path)
        if fields_subset is not None:
            fields = fields[:fields_subset]
        print(f"Processing {len(fields)} field(s), {start}..{end}.")

        state = load_state(state_path)
        key = run_key(start, end)
        run_state = state["runs"].setdefault(key, {})

        backend = GEEBackend()
        backend.initialize(project=gee_project)

        s2_total = process_source(
            "S2", backend.fetch_s2_series, fields, start, end, conn, state, state_path, run_state, "s2_done_field_ids"
        )
        s1_total = process_source(
            "S1", backend.fetch_s1_series, fields, start, end, conn, state, state_path, run_state, "s1_done_field_ids"
        )

        # Reaching here means every field in this window finished — the checkpoint
        # has served its purpose and would only grow the state file forever otherwise.
        state["runs"].pop(key, None)
        save_state(state_path, state)

        print(f"Done. {s2_total} S2 row(s), {s1_total} S1 row(s) loaded for {start}..{end}.")
    finally:
        conn.close()


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--start", default=None, help="Start date, YYYY-MM-DD (inclusive). Required unless --incremental.")
    parser.add_argument("--end", default=None, help="End date, YYYY-MM-DD (exclusive). Defaults to today.")
    parser.add_argument(
        "--incremental", action="store_true",
        help="Pull only what's new since the last successful run (tracked in the state file), for periodic top-ups.",
    )
    parser.add_argument("--fields-subset", type=int, default=None, help="Only process the first N fields (for a quick sanity-check run)")
    parser.add_argument("--db", type=Path, default=default_db_path())
    parser.add_argument("--geojson", type=Path, default=DEFAULT_FIELDS_GEOJSON)
    parser.add_argument("--state-file", type=Path, default=DEFAULT_STATE_FILE)
    parser.add_argument("--gee-project", default=None, help="GEE cloud project ID, if required by your account")
    parser.add_argument("--wipe-synthetic", action="store_true", help="Delete synthetic rows before loading real data")
    args = parser.parse_args()

    today = date.today().isoformat()
    if args.incremental:
        state = load_state(args.state_file)
        last_end = state.get("last_incremental_end")
        if args.start:
            start = args.start
        elif last_end:
            start = (date.fromisoformat(last_end) - timedelta(days=INCREMENTAL_LOOKBACK_DAYS)).isoformat()
        else:
            start = (date.today() - timedelta(days=INCREMENTAL_LOOKBACK_DAYS)).isoformat()
        end = args.end or today
    else:
        if not args.start:
            parser.error("--start is required unless --incremental is set")
        start = args.start
        end = args.end or today

    try:
        run_all(start, end, args.db, args.geojson, args.state_file, args.fields_subset, args.gee_project, args.wipe_synthetic)
    except FileNotFoundError as exc:
        print(str(exc), file=sys.stderr)
        sys.exit(1)

    if args.incremental:
        state = load_state(args.state_file)
        state["last_incremental_end"] = end
        save_state(args.state_file, state)


if __name__ == "__main__":
    main()
