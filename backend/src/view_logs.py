"""
view_logs.py
Quick CLI to inspect enrolled workers and recent access events without
opening the SQLite file directly.

Usage:
    python view_logs.py workers
    python view_logs.py events --limit 20
"""

import argparse
import database as db


def print_workers():
    workers = db.list_workers()
    if not workers:
        print("No workers enrolled yet.")
        return
    print(f"{'ID':<10} {'Name':<22} {'Role':<18} {'Site':<10} {'Active'}")
    print("-" * 70)
    for w in workers:
        print(f"{w['worker_id']:<10} {w['name']:<22} {w['role'] or '-':<18} "
              f"{w['site'] or '-':<10} {'Yes' if w['active'] else 'No'}")


def print_events(limit):
    events = db.recent_events(limit)
    if not events:
        print("No access events logged yet.")
        return
    print(f"{'Time':<20} {'Worker':<20} {'Decision':<12} {'Distance':<10} Note")
    print("-" * 90)
    for e in events:
        ts = e["timestamp"].split(".")[0].replace("T", " ")
        name = e["worker_name"] or e["worker_id"] or "Unknown"
        conf = f"{e['confidence']:.1f}" if e["confidence"] is not None else "-"
        print(f"{ts:<20} {name:<20} {e['decision']:<12} {conf:<10} {e['note'] or ''}")


def main():
    parser = argparse.ArgumentParser(description="View access control data.")
    sub = parser.add_subparsers(dest="cmd", required=True)
    sub.add_parser("workers")
    ev = sub.add_parser("events")
    ev.add_argument("--limit", type=int, default=20)
    args = parser.parse_args()

    db.init_db()
    if args.cmd == "workers":
        print_workers()
    elif args.cmd == "events":
        print_events(args.limit)


if __name__ == "__main__":
    main()
