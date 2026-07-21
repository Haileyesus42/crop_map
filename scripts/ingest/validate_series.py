#!/usr/bin/env python3
"""Sanity-check plot for one field's field_index_series history — the fast way to
eyeball whether an ingestion run produced plausible data before trusting it: real
NDVI should show meher-season green-up/senescence, with cloud gaps clustering in
the kiremt (Jun-Sep) rainy season when Sentinel-2 optical passes get masked out.

Usage:
    python validate_series.py --field-id FLD-000001 --out ndvi_check.png
    python validate_series.py --field-id FLD-000001 --source-detail gee_s2_l2a  # real rows only
"""
from __future__ import annotations

import argparse
import sys
from datetime import datetime
from pathlib import Path
from typing import Optional

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt

from common import default_db_path, open_db


def load_series(conn, field_id: str, source_detail: Optional[str] = None):
    query = (
        "SELECT obs_date, source, source_detail, ndvi, ndmi, vv_backscatter, vh_vv_ratio, cloud_frac, valid "
        "FROM field_index_series WHERE field_id = ?"
    )
    params: list = [field_id]
    if source_detail:
        query += " AND source_detail = ?"
        params.append(source_detail)
    query += " ORDER BY obs_date"
    return conn.execute(query, params).fetchall()


def summarize(rows) -> None:
    s2_rows = [r for r in rows if r["source"] == "S2"]
    s1_rows = [r for r in rows if r["source"] == "S1"]
    print(f"S2 rows: {len(s2_rows)}, S1 rows: {len(s1_rows)}")
    if not s2_rows:
        print("No S2 rows — nothing to check for cloud gaps / seasonality.")
        return

    dates = [datetime.strptime(r["obs_date"], "%Y-%m-%d") for r in s2_rows]
    valid_dates = [datetime.strptime(r["obs_date"], "%Y-%m-%d") for r in s2_rows if r["valid"]]
    print(f"S2 date range: {dates[0].date()} .. {dates[-1].date()}")
    if dates:
        print(
            f"S2 valid (non-cloud-masked) fraction: {len(valid_dates)}/{len(dates)} "
            f"({100 * len(valid_dates) / len(dates):.0f}%)"
        )

    if len(valid_dates) > 1:
        gaps = [(b - a).days for a, b in zip(valid_dates, valid_dates[1:])]
        max_gap = max(gaps)
        max_gap_idx = gaps.index(max_gap)
        print(f"Largest valid-observation gap: {max_gap} days, ending {valid_dates[max_gap_idx + 1].date()}")
        kiremt_gaps = sum(
            1 for a, b in zip(valid_dates, valid_dates[1:]) if (b - a).days > 15 and a.month in (6, 7, 8, 9)
        )
        print(
            f"Gaps >15 days starting in kiremt (Jun-Sep): {kiremt_gaps} — expect several here; "
            "that's the rainy-season cloud shadow, not a bug."
        )

    ndvis = [r["ndvi"] for r in s2_rows if r["valid"] and r["ndvi"] is not None]
    if ndvis:
        print(f"Valid NDVI range: {min(ndvis):.2f} .. {max(ndvis):.2f} (mean {sum(ndvis) / len(ndvis):.2f})")


def plot_series(rows, field_id: str, out_path: Path) -> None:
    s2_rows = [r for r in rows if r["source"] == "S2"]
    s1_rows = [r for r in rows if r["source"] == "S1"]

    fig, axes = plt.subplots(2, 1, figsize=(11, 7), sharex=True)

    ax = axes[0]
    if s2_rows:
        valid = [r for r in s2_rows if r["valid"] and r["ndvi"] is not None]
        masked = [r for r in s2_rows if not r["valid"] or r["ndvi"] is None]
        if valid:
            ax.plot(
                [datetime.strptime(r["obs_date"], "%Y-%m-%d") for r in valid],
                [r["ndvi"] for r in valid],
                "o-", color="#2e7d32", label="NDVI (clear)", markersize=4,
            )
        if masked:
            ax.scatter(
                [datetime.strptime(r["obs_date"], "%Y-%m-%d") for r in masked],
                [0 for _ in masked],
                marker="x", color="#bdbdbd", label="cloud-masked pass", s=20,
            )
    ax.set_ylabel("NDVI")
    ax.set_title(f"{field_id} — Sentinel-2 NDVI (meher green-up/senescence + kiremt cloud gaps)")
    ax.legend(loc="upper right", fontsize=8)
    ax.set_ylim(-0.1, 1.0)

    ax2 = axes[1]
    if s1_rows:
        dates = [datetime.strptime(r["obs_date"], "%Y-%m-%d") for r in s1_rows]
        # vv_backscatter is what the anomaly engine's flood detection actually reads
        # (server/src/engine/run.ts) — plot it as the primary line. vh_vv_ratio is an
        # additional column the real GEE backend fills in but the synthetic seed
        # generator and engine don't use; overlay it on a second axis only when present.
        ax2.plot(dates, [r["vv_backscatter"] for r in s1_rows], "o-", color="#1565c0", markersize=4, label="VV backscatter (dB)")
        ax2.legend(loc="upper right", fontsize=8)
        if any(r["vh_vv_ratio"] is not None for r in s1_rows):
            ax2b = ax2.twinx()
            ax2b.plot(dates, [r["vh_vv_ratio"] for r in s1_rows], "o-", color="#ef6c00", markersize=3, alpha=0.6, label="VH-VV ratio (dB)")
            ax2b.set_ylabel("VH-VV ratio (dB)")
            ax2b.legend(loc="lower right", fontsize=8)
    else:
        ax2.text(0.5, 0.5, "No Sentinel-1 rows", ha="center", va="center", transform=ax2.transAxes)
    ax2.set_ylabel("VV backscatter (dB)")
    ax2.set_title(f"{field_id} — Sentinel-1 backscatter (flood/waterlogging context)")
    ax2.set_xlabel("Date")

    fig.tight_layout()
    fig.savefig(out_path, dpi=120)
    print(f"Saved plot to {out_path}")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--field-id", required=True)
    parser.add_argument("--db", type=Path, default=default_db_path())
    parser.add_argument("--source-detail", default=None, help="Restrict to one source_detail, e.g. gee_s2_l2a (default: all)")
    parser.add_argument("--out", type=Path, default=None, help="Output PNG path (default: <field_id>_series_check.png)")
    args = parser.parse_args()

    conn = open_db(args.db)
    try:
        rows = load_series(conn, args.field_id, args.source_detail)
    finally:
        conn.close()

    if not rows:
        suffix = f" with source_detail={args.source_detail}" if args.source_detail else ""
        print(f"No field_index_series rows found for {args.field_id}{suffix}", file=sys.stderr)
        sys.exit(1)

    summarize(rows)
    out_path = args.out or Path(f"{args.field_id}_series_check.png")
    plot_series(rows, args.field_id, out_path)


if __name__ == "__main__":
    main()
