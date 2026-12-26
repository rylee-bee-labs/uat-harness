"""Drive a real browser at a page and report usability/accessibility findings in plain words.

    python3 uat.py URL [URL ...]      # one report per URL
    python3 uat.py URL --out DIR      # write artifacts under DIR (default: ./uat-out/<slug>)

For every URL it loads the real page in headless Chromium and:
  - records console errors, failed requests, and images that fail to load
  - inventories buttons/links/inputs and interacts with EVERY one for real: a real mouse
    move+down+up at the element's own rendered coordinates (desktop), and a real
    page.touchscreen.tap on a real mobile emulation (iPhone 13) -- not locator.click()'s
    synthetic shortcut -- then checks whether anything actually changed (URL or DOM), and
    flags any hit area under the 44x44 CSS px accessibility minimum before it even taps
  - finds real <form> elements, types into text fields with real keystrokes, picks real
    select/checkbox/radio values, and clicks the real submit control
  - runs axe-core against the page (both passes) and maps violations to the contract
    clauses named in contract-map.json (or $UAT_CONTRACT_MAP -- generic labels, no
    dependency on any other repo's document)
  - records a Playwright trace (trace-desktop.zip / trace-mobile.zip, open with
    `npx playwright show-trace <file>`) and a video for each pass, plus full-page
    screenshots, so a human can watch what actually happened instead of trusting a
    text summary alone
  - writes two reports next to the artifacts: findings.json (machine-readable) and
    report.md (run metadata, PROBLEM/note findings grouped, and what the check does
    NOT prove)

Configuration (environment variables; see docs/agent-reference.md for the full table):
  UAT_NODE_MODULES   path to an existing node_modules with @playwright/test + axe-core
                     (otherwise ./node_modules in this repo, otherwise a bare require)
  UAT_READONLY       unset or 1 (default) = read-only: every non-GET HTTP request is
                     aborted in the browser and recorded as a finding ("would have
                     sent: POST /api/thing"), service workers are blocked, and
                     WebSocket messages are dropped. This blocks HTTP methods and
                     channels, not server mutation (a GET endpoint with side effects
                     still runs). 0 = real writes are allowed
  UAT_CONTRACT_MAP   path to a JSON axe-rule -> contract-clause map
                     (otherwise ./contract-map.json next to the driver)
  UAT_MAX_ELEMENTS   max interactive elements exercised per pass per viewport (default 20)
  UAT_TIMEOUT        seconds to wait for the driver before killing it and withholding
                     its incomplete artifacts (default 420)
  UAT_TOKEN          optional bearer token for a live, authenticated app, sent as
                     `Authorization: Bearer ...`. Environment-only: never written to a
                     config, never echoed, and bound to an explicit origin allowlist.
                     Playwright traces DO record request headers, so the DRIVER redacts
                     the token from every artifact (inside the trace zips too) and
                     finalizes them before promotion (fail closed); this wrapper
                     withholds any leftover staging and re-scans as defence in depth.

This is a thin Python wrapper (house style: absolute paths, quiet stops say why) around
uat_driver.cjs, which does the actual Playwright work in Node -- there is no Python
Playwright package assumed here, and this script does not add one.

Exit code is 1 only if a URL could not be reached at all (browser launch failure, page
never loaded, dependencies unresolvable), or --out came with no URL. Findings
("problem" / "note") are always reported, never turned into a silent pass/fail --
read the report.

NOTE: this really clicks, types into, and submits forms on whatever URL you give it.
Point it at a local dev server or a built static site, never at a page you can't afford
to be clicked on for real (e.g. a production form that emails someone, a live payment
flow). Read-only mode (the default) stops the *non-GET HTTP requests* those clicks
cause from leaving the browser (service workers are blocked and WebSocket messages
are dropped), but the clicks, typing and navigation are still real, and a GET with
side effects still runs -- read-only blocks methods/channels, not server mutation.
UAT_READONLY=0 turns the guard off entirely, so only use that against something you
can mutate.
"""
import json
import os
import re
import shutil
import subprocess
import sys
import time
import zipfile
from pathlib import Path

HERE = Path(__file__).parent
DRIVER = HERE / "uat_driver.cjs"
OUT_ROOT = HERE / "uat-out"

REDACTED = b"[REDACTED]"
# Belt and braces: scrub any bearer credential by shape, not only the value we
# were handed. Catches a token that arrived by another route too.
BEARER_RE = re.compile(rb"(?i)bearer\s+[a-z0-9._~+/=-]{8,}")


def scrub(data: bytes, secret: str) -> bytes:
    if secret:
        data = data.replace(secret.encode("utf-8", "surrogateescape"), REDACTED)
    return BEARER_RE.sub(b"Bearer " + REDACTED, data)


def scrubbed_tail(*outputs: str | bytes | None) -> str:
    parts = [v if isinstance(v, bytes) else v.encode("utf-8", "surrogateescape") for v in outputs if v]
    # Scrub before cutting so a token at the 2000-char boundary cannot survive in half.
    return scrub(b"\n".join(parts), os.environ.get("UAT_TOKEN", "")).decode("utf-8", "replace").strip()[-2000:]


def redact_artifacts(out_dir: Path, secret: str) -> int:
    """Scrub a bearer credential out of every artifact under out_dir.

    Belt-and-braces only: uat_driver.cjs now redacts its own staging tree
    (including the trace zips) before promoting anything into out_dir, so the
    canonical safe path has no token in it by the time this runs. This wrapper
    keeps a second pass for defence in depth.

    WHY REDACTION EXISTS (found by a canary test, not by inspection): Playwright
    tracing records request headers, so a token sent as `Authorization: Bearer
    ...` lands inside trace-*.zip -- specifically trace.network and trace.trace.
    Those zips are exactly what CI uploads as artifacts, and GitHub masks
    secrets in logs but NOT in uploaded files.

    FAIL CLOSED: an unreadable file, corrupt zip or write failure raises
    RuntimeError rather than being skipped -- if we cannot prove the directory
    is token-free, the caller must withhold it. Returns the number of files
    changed.
    """
    if not secret:
        return 0
    touched = 0
    for path in sorted(out_dir.rglob("*")):
        if not path.is_file():
            continue
        if path.suffix == ".zip":
            try:
                with zipfile.ZipFile(path) as zin:
                    entries = [(info, zin.read(info.filename)) for info in zin.infolist()]
            except (zipfile.BadZipFile, OSError) as e:
                raise RuntimeError(f"cannot read zip {path.name}: {e}") from e
            changed = False
            try:
                with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as zout:
                    for info, data in entries:
                        new = scrub(data, secret)
                        changed = changed or (new != data)
                        zout.writestr(info, new)
            except OSError as e:
                raise RuntimeError(f"cannot rewrite zip {path.name}: {e}") from e
            if changed:
                touched += 1
        else:
            try:
                data = path.read_bytes()
            except OSError as e:
                raise RuntimeError(f"cannot read {path.name}: {e}") from e
            new = scrub(data, secret)
            if new != data:
                try:
                    path.write_bytes(new)
                except OSError as e:
                    raise RuntimeError(f"cannot write {path.name}: {e}") from e
                touched += 1
    return touched


def withhold_staging(out_dir: Path) -> int | None:
    """Delete the driver's hidden staging directory (E03, fail closed).

    The driver writes artifacts to `<out_dir>/.staging/` and only promotes them
    after redaction. A timed-out or crashed driver can leave unredacted files
    there; removing the whole directory guarantees an incomplete run contributes
    nothing publishable. Returns the number of files removed, or None when some
    may still be there.
    """
    stage = out_dir / ".staging"
    def count():
        def unreadable(error):
            raise error

        return sum(len(files) for _, _, files in os.walk(stage, onerror=unreadable))

    try:
        stage.lstat()
    except FileNotFoundError:
        return 0
    except OSError as error:
        print(f"uat: cannot inspect staging ({error}), remaining files UNKNOWN", file=sys.stderr)
        return None
    try:
        removed = count()
        shutil.rmtree(stage)
        return removed
    except OSError as error:
        try:
            remaining = count()
        except OSError as recount:
            remaining = f"UNKNOWN ({recount})"
        print(f"uat: staging cleanup failed ({error}), {remaining} staged file(s) remain", file=sys.stderr)
        return None


def slug(url: str) -> str:
    s = url.lower().split("://", 1)[-1]
    return "".join(c if c.isalnum() else "-" for c in s).strip("-")[:80] or "page"


def run_one(url: str, out_dir: Path) -> int:
    out_dir.mkdir(parents=True, exist_ok=True)
    node = shutil.which("node")
    if not node:
        print(f"uat: 'node' not found on PATH -- can't drive a browser without it.", file=sys.stderr)
        return 1
    if not DRIVER.exists():
        print(f"uat: driver missing at {DRIVER} -- was uat_driver.cjs deleted or moved?", file=sys.stderr)
        return 1
    timeout_s = int(os.environ.get("UAT_TIMEOUT", "420") or "420")
    try:
        proc = subprocess.run([node, str(DRIVER), url, str(out_dir)], capture_output=True, text=True, timeout=timeout_s)
    except subprocess.TimeoutExpired as error:
        tail = scrubbed_tail(error.stdout, error.stderr)
        if tail:
            print(tail, file=sys.stderr)
        # E03 fail closed: a killed driver may have left unredacted files in
        # .staging. Withhold the whole staging tree so an incomplete run
        # contributes nothing publishable, then scrub promoted files too.
        withheld = withhold_staging(out_dir)
        try:
            scrubbed = redact_artifacts(out_dir, os.environ.get("UAT_TOKEN", ""))
        except RuntimeError as e:
            scrubbed = 0
            print(f"uat: {url}: redaction after timeout failed ({e}).", file=sys.stderr)
        if withheld:
            print(f"uat: {url}: withheld {withheld} staged file(s) from an incomplete run -- nothing publishable.", file=sys.stderr)
        elif scrubbed:
            print(f"uat: redacted the bearer token from {scrubbed} artifact(s) after the timeout.", file=sys.stderr)
        print(f"uat: {url}: driver did not finish within {timeout_s}s -- a very content-heavy page (many "
              f"interactive elements, two full axe-core scans) can legitimately take 2-3 minutes; "
              f"if this keeps happening, lower UAT_MAX_ELEMENTS (env, default 20), raise UAT_TIMEOUT, or "
              f"check for a real hang.",
              file=sys.stderr)
        return 1
    # The driver finalizes and redacts its own staging tree before promotion, so
    # out_dir already holds token-free artifacts. This wrapper withholds any
    # leftover staging from a crashed run and scrubs again as defence in depth.
    # If redaction fails we cannot prove the directory is token-free: fail the run.
    withheld = withhold_staging(out_dir)
    if withheld is None:
        return 1
    if withheld:
        print(f"uat: {url}: driver left {withheld} unfinished staged file(s); withheld them and failing the run.", file=sys.stderr)
        return 1
    try:
        scrubbed = redact_artifacts(out_dir, os.environ.get("UAT_TOKEN", ""))
    except RuntimeError as e:
        print(f"uat: {url}: artifact redaction failed ({e}) -- refusing to treat the run as complete.", file=sys.stderr)
        return 1
    stdout_lines = [ln for ln in proc.stdout.strip().splitlines() if ln.strip()]
    if not stdout_lines:
        print(f"uat: {url}: driver produced no report -- stderr:\n{scrubbed_tail(proc.stderr)}", file=sys.stderr)
        return 1
    try:
        report = json.loads(stdout_lines[-1])
    except json.JSONDecodeError:
        print(f"uat: {url}: driver output wasn't valid JSON -- stderr:\n{scrubbed_tail(proc.stderr)}", file=sys.stderr)
        return 1

    # E03 fail closed: if the driver could not redact/finalize, it prints the
    # report but exits non-zero and promotes nothing. Refuse the run.
    redaction = report.get("redaction") or {}
    if redaction.get("ok") is False:
        print(f"uat: {url}: artifact finalization failed ({redaction.get('error', 'unknown')}) -- "
              f"nothing publishable was produced.", file=sys.stderr)
        return 1

    print(f"\n=== {url} ===")
    if not report.get("ok", False):
        print(f"  COULD NOT COMPLETE: {report.get('reason', 'unknown reason')}")
        return 1
    findings = report.get("findings", [])
    counts = report.get("counts", {})
    coverage = report.get("coverage", {})
    ro = report.get("readOnly", {})
    problems = [f for f in findings if f["level"] == "problem"]
    notes = [f for f in findings if f["level"] == "note"]
    if ro.get("on", False):
        np = report.get("networkPolicy", {})
        print(f"  READ-ONLY MODE ON: {ro.get('blockedWrites', 0)} non-GET HTTP method(s) blocked; "
              f"{np.get('blockedWebSocketMessages', 0)} WebSocket message(s) dropped; service workers blocked "
              f"-- this blocks methods/channels, it does NOT prove the server was protected from mutation "
              f"(UAT_READONLY=0 allows real writes)")
    else:
        print("  read-only OFF (UAT_READONLY=0): real writes were allowed and may have reached the target")
    print(f"  real mouse clicks tried: {counts.get('mouseClicksTried', 0)} | real touch taps tried: {counts.get('touchTapsTried', 0)} "
          f"| forms filled: {counts.get('formsFilled', 0)} | undersized (<44px) targets: {counts.get('undersizedTargets', 0)}")
    if coverage.get("partial"):
        for name in ("mouse", "touch"):
            item = coverage.get(name)
            detail = f"{item['exercised']} of {item['found']} exercised" if item else "UNKNOWN"
            more = " (raise UAT_MAX_ELEMENTS)" if item and item["found"] > item["limit"] else ""
            print(f"  PARTIAL COVERAGE: {name}: {detail}{more}")
    driver_redacted = redaction.get("changed", 0)
    if driver_redacted or scrubbed:
        print(f"  secrets: bearer token redacted in-driver from {driver_redacted} artifact(s) before publish; "
              f"wrapper re-scan changed {scrubbed}")
    for label, names in (
        ("report", ("report.md", "findings.json")),
        ("screenshots", ("desktop.png", "mobile.png")),
        ("traces (open with `npx playwright show-trace <file>`)", ("trace-desktop.zip", "trace-mobile.zip")),
    ):
        files = [str(out_dir / n) for n in names if (out_dir / n).is_file()]
        if files:
            print(f"  {label}: {' , '.join(files)}")
    videos = {k: v for k, v in (report.get("videos") or {}).items() if v and Path(v).is_file()}
    if videos:
        print(f"  videos: {videos}")
    if not findings:
        print("  no findings -- but see the trace/video before calling this page done; the check is not exhaustive.")
    for f in problems:
        c = f" [{f['contract']}]" if f.get("contract") else ""
        print(f"  PROBLEM  {f['where']}: {f['what']}{c}")
    for f in notes:
        c = f" [{f['contract']}]" if f.get("contract") else ""
        print(f"  note     {f['where']}: {f['what']}{c}")
    return 0  # findings never fail the run; only an unreachable page does (handled above)


def main(argv: list[str]) -> int:
    if not argv:
        print(__doc__)
        return 0
    out_arg = None
    if "--out" in argv:
        i = argv.index("--out")
        out_arg = Path(argv[i + 1])
        del argv[i:i + 2]
    urls = argv
    if not urls:
        print("uat: no URL given, so nothing was checked.", file=sys.stderr)
        return 1
    worst = 0
    used = set()
    for url in urls:
        name = slug(url)
        while name in used:  # /a?b and /a/b read the same as a folder name
            name += "-2"
        used.add(name)
        out_dir = out_arg if (out_arg and len(urls) == 1) else (out_arg / name if out_arg else OUT_ROOT / f"{name}-{int(time.time())}")
        worst = max(worst, run_one(url, out_dir))
    return worst


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
