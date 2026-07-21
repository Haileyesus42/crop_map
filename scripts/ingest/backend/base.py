"""Backend-agnostic interface for pulling per-field satellite index/backscatter series.

Every GEE-specific line in this pipeline lives behind this interface (in
gee_backend.py). Nothing else — export_fields.py, load_db.py, run_all.py's
orchestration, validate_series.py — imports `ee` directly. That's what makes it
possible to swap in a different backend (see openeo_backend.py, and the licensing
note in README.md) without touching anything above this line.
"""
from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass, field as dc_field
from typing import Callable, Iterable, Iterator, Optional, Sequence


@dataclass(frozen=True)
class FieldFeature:
    """One field's identity + boundary, as loaded from fields.geojson."""
    field_id: str
    geometry: dict  # GeoJSON geometry dict (Polygon), WGS84
    kebele: str = ""


@dataclass
class IndexObservation:
    """One row destined for field_index_series. Mirrors the SQLite columns exactly
    so load_db.py can insert/upsert it with no further mapping."""
    field_id: str
    obs_date: str  # 'YYYY-MM-DD'
    source: str  # 'S2' | 'S1'
    source_detail: str  # e.g. 'gee_s2_l2a' | 'gee_s1_grd'
    ndvi: Optional[float] = None
    ndmi: Optional[float] = None
    evi: Optional[float] = None
    savi: Optional[float] = None
    vv_backscatter: Optional[float] = None
    vh_backscatter: Optional[float] = None
    vh_vv_ratio: Optional[float] = None
    cloud_frac: float = 0.0
    valid: bool = True
    extra: dict = dc_field(default_factory=dict)  # backend-specific debug info, not persisted


ProgressCallback = Callable[[str], None]


class SatelliteBackend(ABC):
    """One satellite data provider. See gee_backend.py (implemented) and
    openeo_backend.py (documented stub) for the two concrete options."""

    name: str

    @abstractmethod
    def initialize(self, project: Optional[str] = None) -> None:
        """One-time setup: authenticate, bind to a project/collection. Cheap to call
        more than once; scripts call it at the top of `main()`."""

    @abstractmethod
    def fetch_s2_series(
        self,
        fields: Sequence[FieldFeature],
        start: str,
        end: str,
        progress_cb: Optional[ProgressCallback] = None,
    ) -> Iterator[IndexObservation]:
        """Yield one IndexObservation per (field, Sentinel-2 pass) in [start, end)."""

    @abstractmethod
    def fetch_s1_series(
        self,
        fields: Sequence[FieldFeature],
        start: str,
        end: str,
        progress_cb: Optional[ProgressCallback] = None,
    ) -> Iterator[IndexObservation]:
        """Yield one IndexObservation per (field, Sentinel-1 pass) in [start, end)."""


def chunk(items: Sequence, size: int) -> Iterable[Sequence]:
    """Splits `fields` into request-sized batches — every backend needs this to stay
    inside a provider's per-request payload/computation limits."""
    for i in range(0, len(items), size):
        yield items[i:i + size]
