"""Compare two English Search Console Web performance exports entirely offline."""

import argparse
import csv
from datetime import date, timedelta
from io import TextIOWrapper
from pathlib import Path
from zipfile import ZipFile


QUERIES = ("lixiangqi", "xiangqi", "chinese chess", "xiangqi online", "chinese chess online",
           "how to play chinese chess", "xiangqi analysis", "xiangqi puzzles", "xiangqi database")


def rows(archive, name):
    with archive.open(name) as stream:
        yield from csv.DictReader(TextIOWrapper(stream, encoding="utf-8-sig"))


def count(value):
    return int(value.replace(",", ""))


def read_export(path):
    with ZipFile(path) as archive:
        days = list(rows(archive, "Chart.csv"))
        queries = {row["Top queries"].casefold(): row for row in rows(archive, "Queries.csv")}
    dates = sorted(date.fromisoformat(row["Date"]) for row in days)
    if not dates or any(b - a != timedelta(days=1) for a, b in zip(dates, dates[1:])):
        raise ValueError(f"{path} requires a continuous daily Chart.csv")
    # Query rows can be anonymized or truncated. Only the chart gives property totals.
    clicks = sum(count(row["Clicks"]) for row in days)
    impressions = sum(count(row["Impressions"]) for row in days)
    return dates, clicks, impressions, queries


def compare(previous, current):
    if len(previous[0]) != len(current[0]) or previous[0][-1] >= current[0][0]:
        raise ValueError("Use equal-length, non-overlapping periods in chronological order")
    for dates, clicks, impressions, queries in (previous, current):
        print(f"\n{dates[0]} through {dates[-1]}    {clicks:,} clicks    {impressions:,} impressions")
        if impressions:
            print(f"Overall CTR {clicks / impressions:.2%}")
        if clicks and "lixiangqi" in queries:
            print(f"Exact brand share of clicks {count(queries['lixiangqi']['Clicks']) / clicks:.2%}")
        print(f"{'Exact query':30} {'Clicks':>8} {'Impressions':>12} {'CTR':>9} {'Position':>10}")
        for term in QUERIES:
            row = queries.get(term)
            if row is None:
                print(f"{term:30}   unreported")
            else:
                print(f"{term:30} {row['Clicks']:>8} {row['Impressions']:>12} "
                      f"{row['CTR']:>9} {row['Position']:>10}")
    print(f"\nChange    {current[1] - previous[1]:+,} clicks    "
          f"{current[2] - previous[2]:+,} impressions")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("previous", type=Path)
    parser.add_argument("current", type=Path)
    args = parser.parse_args()
    compare(read_export(args.previous), read_export(args.current))
