"""Compute System Usability Scale (SUS) and task metrics for the Attendo manuscript.

Input : docs/defense-pack/sus_responses.csv  (copy sus_responses_template.csv and add
        one row per participant; use participant codes such as P01, never names)
Output: docs/defense-pack/sus-results.md     (ready-to-paste tables for Chapter 4.7,
        Chapter 5.6 and Appendix F); the same text is printed to the console.

Columns
  participant      participant code (P01, P02, …)
  role             Instructor or Student
  q1 … q10         SUS answers, integers 1 (strongly disagree) to 5 (strongly agree)
  tN_completed     task N completed: Y/N (also 1/0, yes/no); leave blank if not attempted
  tN_time_s        task N time in seconds (optional)
  tN_errors        task N error count (optional)
  tN_seq           task N Single Ease Question, 1–7 (optional)
  for N = 1 … 5

Scoring (Brooke, 1996): odd items contribute (answer − 1), even items (5 − answer);
SUS = 2.5 × sum, range 0–100. Adjective ranges follow the usability kit
(Bangor, Kortum & Miller, 2009; Sauro, 2011): ≥85 Excellent, 71–84 Good,
51–70 OK, ≤50 Poor; 68 is the average benchmark.
Usage: python docs/defense-pack/compute_sus.py [path/to/responses.csv]
"""
from __future__ import annotations

import csv
import statistics
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
DEFAULT_INPUT = HERE / "sus_responses.csv"
OUTPUT = HERE / "sus-results.md"
TASKS = {
    1: "T1 Create class",
    2: "T2 Share invitation",
    3: "T3 Join class",
    4: "T4 Session and check-in",
    5: "T5 Correct and export",
}
TRUE_VALUES = {"y", "yes", "1", "true", "completed"}
FALSE_VALUES = {"n", "no", "0", "false", "failed"}


def adjective(score: float) -> tuple[str, str]:
    if score >= 85:
        return "Excellent", "Acceptable"
    if score >= 71:
        return "Good", "Acceptable"
    if score >= 51:
        return "OK", "Marginal"
    return "Poor", "Not acceptable"


def sus_score(answers: list[int]) -> float:
    total = sum((a - 1) if i % 2 == 0 else (5 - a) for i, a in enumerate(answers))
    return total * 2.5


def number(value: str, kind=float):
    value = (value or "").strip()
    if not value:
        return None
    return kind(value)


def fmt(value, digits=1):
    return "—" if value is None else f"{value:.{digits}f}"


def describe(scores: list[float]) -> dict:
    return {
        "n": len(scores),
        "mean": statistics.mean(scores) if scores else None,
        "sd": statistics.stdev(scores) if len(scores) > 1 else None,
        "median": statistics.median(scores) if scores else None,
        "min": min(scores) if scores else None,
        "max": max(scores) if scores else None,
    }


def load(path: Path) -> list[dict]:
    rows = []
    with path.open(newline="", encoding="utf-8-sig") as handle:
        for line_no, row in enumerate(csv.DictReader(handle), start=2):
            row = {k.strip().lower(): (v or "").strip() for k, v in row.items() if k}
            if not row.get("participant"):
                continue
            try:
                answers = [int(row[f"q{i}"]) for i in range(1, 11)]
            except (KeyError, ValueError):
                raise SystemExit(f"Line {line_no}: q1–q10 must all be integers 1–5")
            if any(a < 1 or a > 5 for a in answers):
                raise SystemExit(f"Line {line_no}: SUS answers must be between 1 and 5")
            tasks = {}
            for t in TASKS:
                done = row.get(f"t{t}_completed", "").lower()
                if done and done not in TRUE_VALUES | FALSE_VALUES:
                    raise SystemExit(f"Line {line_no}: t{t}_completed must be Y or N")
                seq = number(row.get(f"t{t}_seq", ""))
                if seq is not None and not 1 <= seq <= 7:
                    raise SystemExit(f"Line {line_no}: t{t}_seq must be 1–7")
                tasks[t] = {
                    "completed": None if not done else done in TRUE_VALUES,
                    "time": number(row.get(f"t{t}_time_s", "")),
                    "errors": number(row.get(f"t{t}_errors", "")),
                    "seq": seq,
                }
            rows.append({"participant": row["participant"], "role": row.get("role", "") or "—",
                         "answers": answers, "sus": sus_score(answers), "tasks": tasks})
    return rows


def build_report(rows: list[dict]) -> str:
    overall = describe([r["sus"] for r in rows])
    roles = sorted({r["role"] for r in rows})
    out = ["# SUS and Usability Task Results (generated)", "",
           f"Computed by `compute_sus.py` from {len(rows)} participant record(s). "
           "Paste the tables into Chapter 4.7 (Tables 4.8–4.9), Chapter 5.6 and Appendix F.", ""]

    # ---- Chapter 4.7: tasks
    out += ["## For Chapter 4.7", "", "Table 4.8. Usability task results", "",
            "| Task | Attempts | Completion rate | Mean time (s) | Mean errors | Mean SEQ (1–7) |",
            "| --- | --- | --- | --- | --- | --- |"]
    for t, label in TASKS.items():
        attempts = [r["tasks"][t] for r in rows if r["tasks"][t]["completed"] is not None]
        done = [a for a in attempts if a["completed"]]
        times = [a["time"] for a in attempts if a["time"] is not None]
        errors = [a["errors"] for a in attempts if a["errors"] is not None]
        seqs = [a["seq"] for a in attempts if a["seq"] is not None]
        rate = f"{100 * len(done) / len(attempts):.1f}% ({len(done)}/{len(attempts)})" if attempts else "—"
        out.append(f"| {label} | {len(attempts)} | {rate} | {fmt(statistics.mean(times) if times else None)} | "
                   f"{fmt(statistics.mean(errors) if errors else None, 2)} | {fmt(statistics.mean(seqs) if seqs else None, 2)} |")

    # ---- Chapter 4.7: SUS by group
    out += ["", "Table 4.9. System Usability Scale results", "",
            "| Group | n | Mean SUS | SD | Median | Min | Max | Adjective rating | Acceptability |",
            "| --- | --- | --- | --- | --- | --- | --- | --- | --- |"]
    groups = [(role, describe([r["sus"] for r in rows if r["role"] == role])) for role in roles]
    groups.append(("Overall", overall))
    for name, s in groups:
        adj, acc = adjective(s["mean"]) if s["mean"] is not None else ("—", "—")
        out.append(f"| {name} | {s['n']} | {fmt(s['mean'])} | {fmt(s['sd'])} | {fmt(s['median'])} | "
                   f"{fmt(s['min'])} | {fmt(s['max'])} | {adj} | {acc} |")
    out += ["", "SD is the sample standard deviation (n − 1); it is shown as — when a group has one respondent.", ""]

    # ---- Chapter 5.6 paragraph
    if overall["mean"] is not None:
        adj, acc = adjective(overall["mean"])
        relation = "above" if overall["mean"] > 68 else ("equal to" if overall["mean"] == 68 else "below")
        out += ["## For Chapter 5.6", "",
                f"The System Usability Scale was administered to {overall['n']} participants "
                f"({', '.join(f'{sum(1 for r in rows if r['role'] == role)} {role.lower()}' + ('s' if sum(1 for r in rows if r['role'] == role) != 1 else '') for role in roles)}). "
                f"The mean SUS score was {overall['mean']:.1f}"
                + (f" (SD = {overall['sd']:.1f})" if overall["sd"] is not None else "")
                + f", which is {relation} the benchmark of 68 (Sauro, 2011) and corresponds to the adjective rating "
                f"\"{adj}\" ({acc.lower()}) (Bangor et al., 2009). Individual scores ranged from {overall['min']:.1f} to {overall['max']:.1f}.",
                ""]

    # ---- Appendix F
    out += ["## For Appendix F", "", "Table F.1. Individual SUS responses and scores", "",
            "| Participant | Role | Q1 | Q2 | Q3 | Q4 | Q5 | Q6 | Q7 | Q8 | Q9 | Q10 | SUS |",
            "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |"]
    for r in rows:
        out.append(f"| {r['participant']} | {r['role']} | " + " | ".join(str(a) for a in r["answers"]) + f" | {r['sus']:.1f} |")
    out += ["", "Table F.2. Mean response per SUS item", "",
            "| Item | Polarity | Mean response | Mean contribution (0–4) |", "| --- | --- | --- | --- |"]
    for i in range(10):
        values = [r["answers"][i] for r in rows]
        mean = statistics.mean(values)
        contribution = (mean - 1) if i % 2 == 0 else (5 - mean)
        out.append(f"| Q{i + 1} | {'Positive' if i % 2 == 0 else 'Negative'} | {mean:.2f} | {contribution:.2f} |")
    out += ["", "Scoring: SUS = 2.5 × [Σ(odd item − 1) + Σ(5 − even item)] (Brooke, 1996).", ""]
    return "\n".join(out)


def main() -> int:
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8", errors="replace")
    path = Path(sys.argv[1]) if len(sys.argv) > 1 else DEFAULT_INPUT
    if not path.is_file():
        print(f"{path} not found. Copy sus_responses_template.csv to sus_responses.csv and add one row per participant.",
              file=sys.stderr)
        return 2
    rows = load(path)
    if not rows:
        print("No participant rows found; nothing to compute.", file=sys.stderr)
        return 2
    report = build_report(rows)
    OUTPUT.write_text(report, encoding="utf-8")
    print(report)
    print(f"\nWritten to {OUTPUT}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
