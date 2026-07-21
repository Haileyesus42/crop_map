"""Placeholder backend for openEO / Copernicus Data Space Ecosystem.

Not implemented — this documents the swap point if GEE's licensing terms stop
fitting the project (see README.md#licensing). Google Earth Engine's free tier is
for noncommercial research/education use only (earthengine.google.com/noncommercial);
a commercial pilot deployment would need either a paid GEE commercial license or a
different backend. openEO (openeo.org) against the Copernicus Data Space Ecosystem
(dataspace.copernicus.eu) is free for any use case, commercial included, subject to
its own compute-unit quotas.

To implement this for real: `pip install openeo`, authenticate against
https://openeo.dataspace.copernicus.eu, and reproduce fetch_s2_series /
fetch_s1_series using openEO's process graphs (load_collection, mask_scl_dilation
or a cloud-probability band for masking, ndvi()/reduce_dimension for the index math,
aggregate_spatial with the fields' geometries for per-field zonal stats — the openEO
equivalent of GEE's reduceRegions). The SatelliteBackend interface in base.py is
deliberately provider-agnostic so this class is the only new code required; nothing
in export_fields.py, load_db.py, run_all.py, or validate_series.py would need to
change.
"""
from __future__ import annotations

from typing import Iterator, Optional, Sequence

from .base import FieldFeature, IndexObservation, ProgressCallback, SatelliteBackend


class OpenEOBackend(SatelliteBackend):
    name = "openeo_cdse"

    def initialize(self, project: Optional[str] = None) -> None:
        raise NotImplementedError(
            "OpenEOBackend is a documented placeholder, not a working backend. "
            "See this file's module docstring and README.md#licensing for what's "
            "needed to implement it, or use GEEBackend (backend/gee_backend.py) "
            "for now."
        )

    def fetch_s2_series(
        self, fields: Sequence[FieldFeature], start: str, end: str,
        progress_cb: Optional[ProgressCallback] = None,
    ) -> Iterator[IndexObservation]:
        raise NotImplementedError("See initialize().")

    def fetch_s1_series(
        self, fields: Sequence[FieldFeature], start: str, end: str,
        progress_cb: Optional[ProgressCallback] = None,
    ) -> Iterator[IndexObservation]:
        raise NotImplementedError("See initialize().")
