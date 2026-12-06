"""
DRIVE's VIN comes from the private .env file, never from tracked code.
Run from the repo root:  python -m agents.drive.test_drive_vin
Uses TEMP files only. Never prints a VIN.
"""
import os
import re
import tempfile

from agents.drive import vin as v
from agents.drive.prompt import build_drive_prompt, DRIVE_PROMPT
from agents.drive import drive_tools as t

_results = []


def check(name):
    def deco(fn):
        try:
            fn()
            _results.append((name, True, ""))
            print(f"PASS  {name}")
        except Exception as e:
            _results.append((name, False, repr(e)))
            print(f"FAIL  {name}  -> {e!r}")
        return fn
    return deco


# A made-up, valid-looking VIN built from pieces, so no 17-character VIN
# appears as text anywhere in this file.
FAKE = "7" + "A" * 10 + "123456"
OTHER = "5" + "B" * 10 + "654321"


def env_file(text):
    d = tempfile.mkdtemp(prefix="vin_test_")
    p = os.path.join(d, ".env")
    with open(p, "w", encoding="utf-8") as f:
        f.write(text)
    return p


def without_system_var():
    os.environ.pop("DRIVE_VIN", None)


@check("L1 sanity: the fake VIN is 17 characters and valid by the rule")
def _():
    assert len(FAKE) == 17 and v.vin_status(env_file(f"DRIVE_VIN={FAKE}\n")) == "ok"


@check("L1 the placeholder is deliberately NOT a valid VIN")
def _():
    assert len(v.PLACEHOLDER_VIN) == 17
    assert not v._VIN_RE.match(v.PLACEHOLDER_VIN)


@check("L2 valid VIN in the .env file is used")
def _():
    without_system_var()
    assert v.get_vin(env_file(f"DRIVE_VIN={FAKE}\n")) == FAKE


@check("L2 lowercase and spaces are tidied")
def _():
    without_system_var()
    assert v.get_vin(env_file(f"DRIVE_VIN=  {FAKE.lower()}  \n")) == FAKE


@check("L2 not set -> placeholder, status 'not set'")
def _():
    without_system_var()
    p = env_file("OTHER_THING=1\n")
    assert v.get_vin(p) == v.PLACEHOLDER_VIN and v.vin_status(p) == "not set"


@check("L2 missing .env file -> placeholder, no crash")
def _():
    without_system_var()
    p = os.path.join(tempfile.mkdtemp(prefix="vin_test_"), "nope.env")
    assert v.get_vin(p) == v.PLACEHOLDER_VIN and v.vin_status(p) == "not set"


@check("L2 invalid values -> placeholder, status 'invalid' (short, long, I/O/Q, junk)")
def _():
    without_system_var()
    for bad in (FAKE[:16], FAKE + "1", FAKE[:16] + "I", FAKE[:16] + "O",
                FAKE[:16] + "Q", "not a vin at all", "7" + "A" * 9 + " 123456"):
        p = env_file(f"DRIVE_VIN={bad}\n")
        assert v.get_vin(p) == v.PLACEHOLDER_VIN, bad
        assert v.vin_status(p) == "invalid", bad


@check("L2 the .env file wins over a stale system variable (Lesson #12)")
def _():
    os.environ["DRIVE_VIN"] = OTHER
    try:
        assert v.get_vin(env_file(f"DRIVE_VIN={FAKE}\n")) == FAKE
    finally:
        without_system_var()


@check("L2 a system variable is used only when the .env has no value")
def _():
    os.environ["DRIVE_VIN"] = OTHER
    try:
        assert v.get_vin(env_file("OTHER_THING=1\n")) == OTHER
    finally:
        without_system_var()


@check("L2 FORGE_ENV_PATH points the reader at another file")
def _():
    without_system_var()
    os.environ["FORGE_ENV_PATH"] = env_file(f"DRIVE_VIN={FAKE}\n")
    try:
        assert v.get_vin() == FAKE
    finally:
        os.environ.pop("FORGE_ENV_PATH", None)


@check("L2 status never returns the VIN itself")
def _():
    without_system_var()
    for text in (f"DRIVE_VIN={FAKE}\n", "DRIVE_VIN=bad\n", ""):
        s = v.vin_status(env_file(text))
        assert s in ("ok", "not set", "invalid") and FAKE not in s


@check("L2 prompt: the VIN is filled in, placeholder gone, length unchanged")
def _():
    p = build_drive_prompt(FAKE)
    assert FAKE in p and v.PLACEHOLDER_VIN not in p
    assert len(p) == len(build_drive_prompt(v.PLACEHOLDER_VIN)) == 1946


@check("L2 prompt: without a real VIN the placeholder stays, nothing breaks")
def _():
    assert v.PLACEHOLDER_VIN in build_drive_prompt(v.PLACEHOLDER_VIN)


@check("L2 the live DRIVE_PROMPT carries exactly the VIN get_vin() returns")
def _():
    assert v.get_vin() in DRIVE_PROMPT and len(DRIVE_PROMPT) == 1946


@check("L2 importing the prompt with a .env that holds a VIN puts that VIN in DRIVE_PROMPT")
def _():
    import importlib
    from agents.drive import prompt as prompt_module
    without_system_var()
    os.environ["FORGE_ENV_PATH"] = env_file(f"DRIVE_VIN={FAKE}\n")
    try:
        reloaded = importlib.reload(prompt_module)
        assert FAKE in reloaded.DRIVE_PROMPT and v.PLACEHOLDER_VIN not in reloaded.DRIVE_PROMPT
    finally:
        os.environ.pop("FORGE_ENV_PATH", None)
        importlib.reload(prompt_module)


@check("L2 auto-created vehicle file uses get_vin()")
def _():
    d = tempfile.mkdtemp(prefix="vin_test_")
    os.environ["VEHICLE_DATA_PATH"] = os.path.join(d, "vehicle.json")
    try:
        data = t.load_data()
        assert t.get_active_vehicle(data)["vin"] == v.get_vin()
    finally:
        os.environ.pop("VEHICLE_DATA_PATH", None)


@check("L1 no VIN-shaped text in tracked code or reference files (privacy guard)")
def _():
    rx = re.compile(r"\b[A-HJ-NPR-Z0-9]{17}\b")
    bad = []
    for top in ("agents", "shared", "reference"):
        for root, _dirs, files in os.walk(os.path.join(v._REPO_ROOT, top)):
            for name in files:
                if not name.endswith((".py", ".json", ".md", ".txt", ".html", ".js")):
                    continue
                path = os.path.join(root, name)
                with open(path, encoding="utf-8", errors="ignore") as f:
                    text = f.read()
                for m in rx.finditer(text):
                    s = m.group(0)
                    if any(c.isdigit() for c in s) and any(c.isalpha() for c in s):
                        bad.append(os.path.relpath(path, v._REPO_ROOT))
                        break
    assert not bad, f"VIN-shaped text in: {bad}"


@check("L1 vin.py has no VIN-shaped literal and reads the file with dotenv_values")
def _():
    with open(v.__file__, encoding="utf-8") as f:
        src = f.read()
    assert "dotenv_values" in src and "override" not in src


passed = sum(1 for _, ok, _ in _results if ok)
print(f"\n{passed}/{len(_results)} passed")
raise SystemExit(0 if passed == len(_results) else 1)