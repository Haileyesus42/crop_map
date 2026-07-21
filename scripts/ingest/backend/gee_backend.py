"""Google Earth Engine backend — the only file in this pipeline that imports `ee`.

Quota / batching strategy (read this before running against the full 800 fields):
Earth Engine's Python client is synchronous — every `.getInfo()` is a server round
trip, and there's no bulk "compute N unrelated things in one call" primitive for
per-image, per-field zonal stats. The approach here is the standard one for this
scale of problem: `image.reduceRegions(fields_fc, reducer, scale)` computes stats for
*every field in one FeatureCollection in a single server-side call* — that's what
keeps this tractable. Fields are still chunked (default 200 per request) because a
FeatureCollection with all 800 field geometries plus a 10m-scale reduction can trip
GEE's per-request computation/response-size limits; images are then iterated one at a
time (one reduceRegions call each) because there's no equivalent "reduceRegions
across an ImageCollection" primitive. For the full 3-year backfill across 800 fields
(~seasonal S2 revisit ≈ 219 images/period) that's roughly `images × field_chunks`
round trips — expect this to take a while (see README.md#expected-runtime) and use
`run_all.py`'s resumable state file rather than trying to do it all in one sitting.
"""
from __future__ import annotations

from typing import Iterator, Optional, Sequence

from .base import FieldFeature, IndexObservation, ProgressCallback, SatelliteBackend, chunk

try:
    import ee
except ImportError as exc:  # pragma: no cover — exercised only when earthengine-api is missing
    raise ImportError(
        "earthengine-api is required for GEEBackend. Install it with "
        "`pip install earthengine-api` and run `earthengine authenticate` once "
        "(see scripts/ingest/README.md) before using this backend."
    ) from exc

FIELD_CHUNK_SIZE = 200  # fields per reduceRegions() call
NEGATIVE_BUFFER_M = -10  # only fully-inside pixels, where the plot is large enough
CLOUD_PROB_THRESHOLD = 40  # s2cloudless probability (%) above which a pixel is masked
SCL_CLOUD_SHADOW_CLASSES = [3, 8, 9, 10]  # shadow, cloud-medium-prob, cloud-high-prob, cirrus
CLOUD_FRAC_INVALID_THRESHOLD = 0.4


def _field_to_ee_feature(f: FieldFeature) -> "ee.Feature":
    geom = ee.Geometry(f.geometry)
    buffered = geom.buffer(NEGATIVE_BUFFER_M)
    # Smallholder plots (0.1-3ha) can vanish under a 10m negative buffer — fall back
    # to the raw geometry's centroid, so reduceRegion picks up the single covering
    # pixel instead of returning nothing for the field.
    region = ee.Algorithms.If(buffered.area(1).gt(0), buffered, geom.centroid(1))
    return ee.Feature(ee.Geometry(region), {"field_id": f.field_id})


def _fields_to_fc(fields: Sequence[FieldFeature]) -> "ee.FeatureCollection":
    return ee.FeatureCollection([_field_to_ee_feature(f) for f in fields])


def _mask_and_flag_s2(image: "ee.Image") -> "ee.Image":
    """Masks cloud/shadow pixels on the reflectance bands, and adds an *unmasked*
    `is_clear` 0/1 band — reduceRegions' mean of `is_clear` over a field's pixels then
    gives the clear-pixel fraction directly (masked bands would only average the
    already-clear subset, which isn't what we want for cloud_frac)."""
    scl = image.select("SCL")
    cloud_prob = ee.Image(image.get("s2cloudless")).select("probability")
    is_clear = (
        cloud_prob.lt(CLOUD_PROB_THRESHOLD)
        .And(scl.remap(SCL_CLOUD_SHADOW_CLASSES, [0] * len(SCL_CLOUD_SHADOW_CLASSES), 1).eq(1))
        .rename("is_clear")
    )
    return image.updateMask(is_clear).addBands(is_clear, overwrite=True)


def _add_indices(image: "ee.Image") -> "ee.Image":
    b = image.select(["B2", "B3", "B4", "B8", "B11"], ["blue", "green", "red", "nir", "swir1"]).divide(10000)
    ndvi = b.normalizedDifference(["nir", "red"]).rename("ndvi")
    ndmi = b.normalizedDifference(["nir", "swir1"]).rename("ndmi")
    evi = b.expression(
        "2.5 * (nir - red) / (nir + 6 * red - 7.5 * blue + 1)",
        {"nir": b.select("nir"), "red": b.select("red"), "blue": b.select("blue")},
    ).rename("evi")
    savi = b.expression(
        "1.5 * (nir - red) / (nir + red + 0.5)",
        {"nir": b.select("nir"), "red": b.select("red")},
    ).rename("savi")
    return image.addBands([ndvi, ndmi, evi, savi])


class GEEBackend(SatelliteBackend):
    name = "gee"

    def __init__(self, field_chunk_size: int = FIELD_CHUNK_SIZE):
        self.field_chunk_size = field_chunk_size
        self._initialized = False

    def initialize(self, project: Optional[str] = None) -> None:
        if self._initialized:
            return
        if project:
            ee.Initialize(project=project)
        else:
            ee.Initialize()
        self._initialized = True

    def fetch_s2_series(
        self, fields: Sequence[FieldFeature], start: str, end: str,
        progress_cb: Optional[ProgressCallback] = None,
    ) -> Iterator[IndexObservation]:
        self.initialize()
        s2 = ee.ImageCollection("COPERNICUS/S2_SR_HARMONIZED").filterDate(start, end)
        s2_clouds = ee.ImageCollection("COPERNICUS/S2_CLOUD_PROBABILITY").filterDate(start, end)
        joined = ee.Join.saveFirst("s2cloudless").apply(
            primary=s2, secondary=s2_clouds,
            condition=ee.Filter.equals(leftField="system:index", rightField="system:index"),
        )
        images = ee.ImageCollection(joined).map(_mask_and_flag_s2).map(_add_indices)
        bands = ["ndvi", "ndmi", "evi", "savi", "is_clear"]

        for field_chunk in chunk(list(fields), self.field_chunk_size):
            fc = _fields_to_fc(field_chunk)
            filtered = images.filterBounds(fc)
            image_list = filtered.toList(filtered.size())
            n = image_list.size().getInfo()
            for i in range(n):
                image = ee.Image(image_list.get(i))
                date_str = image.date().format("YYYY-MM-dd").getInfo()
                stats = image.select(bands).reduceRegions(collection=fc, reducer=ee.Reducer.mean(), scale=10)
                features = stats.getInfo()["features"]
                for feat in features:
                    props = feat["properties"]
                    clear_fraction = props.get("is_clear")
                    cloud_frac = round(1 - clear_fraction, 3) if clear_fraction is not None else 1.0
                    valid = cloud_frac <= CLOUD_FRAC_INVALID_THRESHOLD and props.get("ndvi") is not None
                    yield IndexObservation(
                        field_id=props["field_id"], obs_date=date_str, source="S2", source_detail="gee_s2_l2a",
                        ndvi=props.get("ndvi"), ndmi=props.get("ndmi"), evi=props.get("evi"), savi=props.get("savi"),
                        cloud_frac=cloud_frac, valid=valid,
                    )
                if progress_cb:
                    progress_cb(f"S2 {date_str}: {len(features)} fields ({i + 1}/{n} images in this chunk)")

    def fetch_s1_series(
        self, fields: Sequence[FieldFeature], start: str, end: str,
        progress_cb: Optional[ProgressCallback] = None,
    ) -> Iterator[IndexObservation]:
        self.initialize()
        s1 = (
            ee.ImageCollection("COPERNICUS/S1_GRD")
            .filterDate(start, end)
            .filter(ee.Filter.eq("instrumentMode", "IW"))
            .filter(ee.Filter.listContains("transmitterReceiverPolarisation", "VV"))
            .filter(ee.Filter.listContains("transmitterReceiverPolarisation", "VH"))
        )

        for field_chunk in chunk(list(fields), self.field_chunk_size):
            fc = _fields_to_fc(field_chunk)
            filtered = s1.filterBounds(fc)
            image_list = filtered.toList(filtered.size())
            n = image_list.size().getInfo()
            for i in range(n):
                image = ee.Image(image_list.get(i))
                date_str = image.date().format("YYYY-MM-dd").getInfo()
                ratio_db = image.select("VH").subtract(image.select("VV")).rename("vh_vv_ratio_db")
                stats = image.select(["VV", "VH"]).addBands(ratio_db).reduceRegions(
                    collection=fc, reducer=ee.Reducer.mean(), scale=10,
                )
                features = stats.getInfo()["features"]
                for feat in features:
                    props = feat["properties"]
                    yield IndexObservation(
                        field_id=props["field_id"], obs_date=date_str, source="S1", source_detail="gee_s1_grd",
                        vv_backscatter=props.get("VV"), vh_backscatter=props.get("VH"),
                        vh_vv_ratio=props.get("vh_vv_ratio_db"), cloud_frac=0.0, valid=True,
                    )
                if progress_cb:
                    progress_cb(f"S1 {date_str}: {len(features)} fields ({i + 1}/{n} images in this chunk)")
