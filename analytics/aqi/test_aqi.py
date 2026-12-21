"""Unit tests & cross-language parity verification for CPCB NAQI calculation."""

import json
import subprocess
import unittest
from pathlib import Path

from aqi import calculate_aqi


class TestCpcbAqi(unittest.TestCase):
    def test_pm25_112_4_poor(self) -> None:
        res = calculate_aqi(pm25=112.4)
        self.assertEqual(res["aqi"], 275)
        self.assertEqual(res["category"], "Poor")
        self.assertEqual(res["color"], "#FF9900")
        self.assertEqual(res["dominant_pollutant"], "pm25")

    def test_pm25_270_severe(self) -> None:
        res = calculate_aqi(pm25=270.0)
        self.assertGreaterEqual(res["aqi"], 401)
        self.assertEqual(res["aqi"], 409)
        self.assertEqual(res["category"], "Severe")
        self.assertEqual(res["color"], "#C00000")
        self.assertEqual(res["dominant_pollutant"], "pm25")

    def test_pm25_45_satisfactory(self) -> None:
        res = calculate_aqi(pm25=45.0)
        self.assertIn(res["aqi"], (75, 76))
        self.assertEqual(res["category"], "Satisfactory")
        self.assertEqual(res["color"], "#92D050")
        self.assertEqual(res["dominant_pollutant"], "pm25")

    def test_max_dominant_pollutant_logic(self) -> None:
        # PM2.5=112.4 (I=275) vs PM10=186.2 (I=158) vs CO=2.4 (I=106) -> MAX=275 (pm25)
        res = calculate_aqi(pm25=112.4, pm10=186.2, co=2.4)
        self.assertEqual(res["aqi"], 275)
        self.assertEqual(res["dominant_pollutant"], "pm25")
        self.assertEqual(res["sub_indices"], {"pm25": 275, "pm10": 158, "co": 106})

        # PM10 dominates when PM10=380 (I=338) > PM2.5=45 (I=76)
        res_pm10 = calculate_aqi(pm25=45.0, pm10=380.0, co=1.0)
        self.assertEqual(res_pm10["dominant_pollutant"], "pm10")
        self.assertEqual(res_pm10["category"], "Very Poor")

    def test_good_band(self) -> None:
        res = calculate_aqi(pm25=15.0, pm10=25.0, co=0.5)
        self.assertEqual(res["aqi"], 25)
        self.assertEqual(res["category"], "Good")
        self.assertEqual(res["color"], "#00B050")

    def test_python_and_js_exact_parity(self) -> None:
        js_path = Path(__file__).resolve().parent / "aqi.js"
        vectors = [
            (15.0, 25.0, 0.5),
            (45.0, 80.0, 1.5),
            (112.4, 186.2, 2.4),
            (270.0, 450.0, 5.0),
            (45.0, 380.0, 1.0),
        ]
        for pm25, pm10, co in vectors:
            py_res = calculate_aqi(pm25, pm10, co)
            js_code = (
                f"const {{ calculateAqi }} = require({json.dumps(str(js_path))});"
                f"console.log(JSON.stringify(calculateAqi({pm25}, {pm10}, {co})));"
            )
            out = subprocess.check_output(["node", "-e", js_code], text=True)
            js_res = json.loads(out)
            self.assertEqual(py_res, js_res, f"Mismatch for vector {(pm25, pm10, co)}")


if __name__ == "__main__":
    unittest.main(verbosity=2)
