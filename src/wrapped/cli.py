"""Run the stats engine on a local clone: python -m wrapped.cli <repo> [--year 2026]"""
import argparse
import datetime as dt
import json
import sys

from . import library
from .engine import report


def main() -> None:
    ap = argparse.ArgumentParser(description="Homelab Wrapped for a local git repo")
    ap.add_argument("repo")
    ap.add_argument("--year", type=int, default=dt.date.today().year)
    ap.add_argument("--name")
    a = ap.parse_args()
    result = report(a.repo, a.year, a.name)
    result["copy"] = library.write(result)
    json.dump(result, sys.stdout, indent=2)
    print()


if __name__ == "__main__":
    main()
