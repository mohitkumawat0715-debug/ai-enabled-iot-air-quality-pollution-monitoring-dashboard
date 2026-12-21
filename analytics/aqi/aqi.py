"""CPCB NAQI (India) Air Quality Index Calculator.

Single-source breakpoints loaded from analytics/aqi/aqi_breakpoints.json.
Strictly matches docs/architecture.md, backend/src/services/aqi.service.ts,
firmware/include/filter.h, and analytics/thingspeak/aqi_category.m.
"""

from __future__ import annotations

import json
import math
from pathlib import Path
from typing import Any

_BP_PATH = Path(__file__).resolve().parent / "aqi_breakpoints.json"
with _BP_PATH.open("r", encoding="utf-8") as _f:
    _CONFIG: dict[str, Any] = json.load(_f)


def _round_half_up(value: float) -> int:
    """Match C++ lroundf / JS Math.round / MATLAB round for non-negative values."""
    return int(math.floor(value + 0.5))


def calc_sub_index(conc: float, pollutant: str) -> int:
    """Calculate CPCB sub-index I_p for a single pollutant using linear interpolation."""
    if conc is None or math.isnan(conc) or math.isinf(conc) or conc < 0:
        return 0

    table = _CONFIG["pollutants"][pollutant]["breakpoints"]
    for bp in table:
        if conc <= bp["bpHi"]:
            span = bp["bpHi"] - bp["bpLo"]
            if span <= 0:
                return int(bp["iHi"])
            val = ((bp["iHi"] - bp["iLo"]) / span) * (conc - bp["bpLo"]) + bp["iLo"]
            return max(0, min(500, _round_half_up(val)))
    return 500


def classify_aqi(aqi: int) -> dict[str, str]:
    """Map numeric AQI (0-500) to CPCB 6-band category, hex color, and health impact."""
    clamped = max(0, min(500, int(aqi)))
    for band in _CONFIG["categories"]:
        if band["min"] <= clamped <= band["max"]:
            return {
                "category": band["category"],
                "color": band["color"],
                "health_impact": band["health_impact"],
            }
    last = _CONFIG["categories"][-1]
    return {
        "category": last["category"],
        "color": last["color"],
        "health_impact": last["health_impact"],
    }


def calculate_aqi(pm25: float, pm10: float = 0.0, co: float = 0.0) -> dict[str, Any]:
    """Calculate overall CPCB NAQI from PM2.5 (ug/m3), PM10 (ug/m3), and CO (mg/m3)."""
    sub_indices = {
        "pm25": calc_sub_index(float(pm25), "pm25"),
        "pm10": calc_sub_index(float(pm10), "pm10"),
        "co": calc_sub_index(float(co), "co"),
    }

    dominant_pollutant = max(sub_indices, key=lambda k: sub_indices[k])
    overall_aqi = sub_indices[dominant_pollutant]
    band = classify_aqi(overall_aqi)

    return {
        "aqi": overall_aqi,
        "category": band["category"],
        "color": band["color"],
        "health_impact": band["health_impact"],
        "dominant_pollutant": dominant_pollutant,
        "sub_indices": sub_indices,
    }


if __name__ == "__main__":
    sample = calculate_aqi(pm25=112.4, pm10=186.2, co=2.4)
    print(json.dumps(sample, indent=2))
