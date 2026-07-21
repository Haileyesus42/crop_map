"""Shared, backend-agnostic helpers used by every script in this pipeline."""
from __future__ import annotations

import json
import sqlite3
from pathlib import Path
from typing import List, Optional, Sequence

from backend.base import FieldFeature

INGEST_DIR = Path(__file__).resolve().parent
DEFAULT_FIELDS_GEOJSON = INGEST_DIR / "data" / "fields.geojson"
DEFAULT_STATE_FILE = INGEST_DIR / "data" / ".ingest_state.json"


def default_db_path() -> Path:
    return INGEST_DIR.parents[1] / "server" / "data" / "crop_map.sqlite"


def open_db(db_path: Path) -> sqlite3.Connection:
    if not db_path.exists():
        raise FileNotFoundError(
            f"Database not found at {db_path} — run `npm run seed` (from the repo root) first."
        )
    conn = sqlite3.connect(str(db_path))
    conn.row_factory = sqlite3.Row
    return conn


def load_field_features(
    geojson_path: Path = DEFAULT_FIELDS_GEOJSON, field_ids: Optional[Sequence[str]] = None
) -> List[FieldFeature]:
    """Loads the FeatureCollection written by export_fields.py."""
    if not geojson_path.exists():
        raise FileNotFoundError(f"{geojson_path} not found — run export_fields.py first.")
    fc = json.loads(geojson_path.read_text())
    wanted = set(field_ids) if field_ids else None
    out = []
    for feat in fc["features"]:
        props = feat["properties"]
        fid = props["field_id"]
        if wanted is not None and fid not in wanted:
            continue
        out.append(FieldFeature(field_id=fid, geometry=feat["geometry"], kebele=props.get("kebele", "")))
    return out
