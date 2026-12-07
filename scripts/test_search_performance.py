from contextlib import redirect_stdout
from io import BytesIO, StringIO
import unittest
from zipfile import ZipFile

from scripts.search_performance import compare, read_export


def fixture(day, clicks):
    data = BytesIO()
    with ZipFile(data, "w") as archive:
        archive.writestr("Chart.csv", f"Date,Clicks,Impressions\n{day},{clicks},\"1,234\"\n")
        archive.writestr("Queries.csv", "\ufeffTop queries,Clicks,Impressions,CTR,Position\n"
                                        "LiXiangQi,3,4,75%,1.2\nxiangqi,0,2,0%,10.2\n")
    return read_export(data)


class SearchPerformanceTest(unittest.TestCase):
    def test_totals_include_unreported_queries(self):
        output = StringIO()
        with redirect_stdout(output):
            compare(fixture("2026-01-01", 5), fixture("2026-01-02", 12))
        report = output.getvalue()
        self.assertIn("1,234 impressions", report)
        self.assertIn("25.00%", report)
        self.assertIn("+7 clicks", report)
        self.assertRegex(report, r"chinese chess +unreported")
        self.assertRegex(report, r"xiangqi +0 +2 +0% +10.2")

    def test_overlapping_exports_are_rejected(self):
        period = fixture("2026-01-01", 5)
        with self.assertRaises(ValueError):
            compare(period, period)
