"""
ASSET - where the Financial Tracker data file path comes from (L1 static, L2 smoke, L5 extreme).
The path must come from FORGE's shared/.env by NAME, so it never depends on which module was imported
first, and the .env must win over a stale Windows variable (Lesson #12). Synthetic temp files only;
NEVER touches the real shared/.env or the real data file.
Run from the repo root:  python -m agents.asset.test_asset_envpath
"""
import ast, os, subprocess, sys, tempfile
sys.path.insert(0, os.path.abspath("."))

from agents.asset import asset_tools as T

results = []
def check(name, cond, detail=""):
    status = "PASS" if cond else "FAIL"
    results.append((status, name, detail))
    print(f"[{status}] {name}" + (f" - {detail}" if detail and status == "FAIL" else ""))

ROOT = os.path.abspath(".")
src = open(os.path.join(ROOT, "agents", "asset", "asset_tools.py"), encoding="utf-8").read()
tree = ast.parse(src)
OLD = ""  # there is no fallback file any more
tmp = tempfile.mkdtemp(prefix="asset_envpath_")

def env_file(text, name="x.env"):
    p = os.path.join(tmp, name)
    with open(p, "w", encoding="utf-8") as f:
        f.write(text)
    return p

# ---------- L1 static ----------
check("L1 asset_tools has no load_dotenv call (it reads the .env file by name instead)", "load_dotenv(" not in src)
check("L1 asset_tools reads the file with dotenv_values", "dotenv_values(" in src)
check("L1 there is no fallback to the old tracker's file", "financial-tracker-data.json" not in src and not hasattr(T, "_OLD_TRACKER_FILE"))
check("L1 no bare except in asset_tools", not any(isinstance(n, ast.ExceptHandler) and n.type is None for n in ast.walk(tree)))
check("L1 the module constant is set from the helper", "FINANCIAL_DATA_PATH = _configured_data_path()" in src)

# ---------- L2 the rule: .env, then process environment, then the old file ----------
f = env_file("GEMINI_API_KEY=abc\nFINANCIAL_DATA_PATH=D:\\new\\file.json\n")
check("L2 the .env value is used", T._configured_data_path(f, {}) == "D:\\new\\file.json")
check("L2 the .env WINS over a stale process variable", T._configured_data_path(f, {"FINANCIAL_DATA_PATH": "D:\\stale.json"}) == "D:\\new\\file.json")
check("L2 no .env file -> the process variable", T._configured_data_path(os.path.join(tmp, "missing.env"), {"FINANCIAL_DATA_PATH": "D:\\from_env.json"}) == "D:\\from_env.json")
check("L2 neither -> the old tracker file", T._configured_data_path(os.path.join(tmp, "missing.env"), {}) == OLD)
check("L2 a .env without the setting -> the process variable", T._configured_data_path(env_file("A=1\n", "a.env"), {"FINANCIAL_DATA_PATH": "D:\\p.json"}) == "D:\\p.json")
check("L2 a blank setting in the .env is ignored", T._configured_data_path(env_file("FINANCIAL_DATA_PATH=\n", "b.env"), {"FINANCIAL_DATA_PATH": "D:\\p2.json"}) == "D:\\p2.json")
check("L2 a commented-out line is ignored", T._configured_data_path(env_file("# FINANCIAL_DATA_PATH=D:\\no.json\n", "c.env"), {}) == OLD)
check("L2 quotes and spaces around the value are removed", T._configured_data_path(env_file('FINANCIAL_DATA_PATH = "D:\\q.json" \n', "d.env"), {}) == "D:\\q.json")
check("L2 a setting that is only spaces inside quotes counts as blank", T._configured_data_path(env_file('FINANCIAL_DATA_PATH="   "\n', "e.env"), {"FINANCIAL_DATA_PATH": "D:\\p3.json"}) == "D:\\p3.json")
check("L2 the default settings file is shared/.env inside the FORGE folder", 'os.path.join(_REPO_ROOT, "shared", ".env")' in src and os.path.isdir(os.path.join(T._REPO_ROOT, "shared")) and os.path.isdir(os.path.join(T._REPO_ROOT, "agents")))
check("L2 FORGE_ENV_FILE in the environment chooses the .env file", T._configured_data_path(None, {"FORGE_ENV_FILE": f}) == "D:\\new\\file.json")
check("L2 a blank FORGE_ENV_FILE is ignored (falls to shared/.env, then the rest)", T._configured_data_path(None, {"FORGE_ENV_FILE": "  "}) in (OLD, T._configured_data_path(os.path.join(ROOT, "shared", ".env"), {})))
check("L2 the real module constant is a non-empty text", isinstance(T.FINANCIAL_DATA_PATH, str) and len(T.FINANCIAL_DATA_PATH) > 3)

# ---------- L5 a fresh process that imports ONLY asset_tools (the import-order trap) ----------
good_env = env_file("FINANCIAL_DATA_PATH=D:\\fresh\\process.json\n", "fresh.env")
code = "from agents.asset import asset_tools as T; print(T.FINANCIAL_DATA_PATH)"
def fresh(env_extra, cwd=ROOT):
    e = {k: v for k, v in os.environ.items() if k not in ("FINANCIAL_DATA_PATH", "FORGE_ENV_FILE")}
    e.update(env_extra)
    r = subprocess.run([sys.executable, "-c", code], cwd=cwd, env=e, capture_output=True, text=True)
    return r.returncode, r.stdout.strip(), r.stderr.strip()
rc, out, err = fresh({"FORGE_ENV_FILE": good_env, "FINANCIAL_DATA_PATH": "D:\\stale\\windows.json"})
check("L5 fresh process, only asset_tools imported: the .env path is used even with a stale variable", rc == 0 and out == "D:\\fresh\\process.json", f"{rc} {out!r} {err[-200:]}")
rc, out, err = fresh({"FORGE_ENV_FILE": os.path.join(tmp, "nope.env"), "FINANCIAL_DATA_PATH": "D:\\only\\var.json"})
check("L5 fresh process with a missing .env: the variable is used, no crash", rc == 0 and out == "D:\\only\\var.json", f"{rc} {out!r} {err[-200:]}")
junk = os.path.join(tmp, "junk.env"); open(junk, "wb").write(b"\x00\xff\xfe\x80 not text \n=== \nFINANCIAL_DATA_PATH\n")
rc, out, err = fresh({"FORGE_ENV_FILE": junk, "FINANCIAL_DATA_PATH": "D:\\only\\var.json"})
check("L5 a junk .env fails LOUDLY and names the file (never silently uses another path)", rc != 0 and out == "" and "cannot read the settings file" in err and "junk.env" in err, f"{rc} {out!r} {err[-200:]}")
try:
    T._configured_data_path(junk, {"FINANCIAL_DATA_PATH": "D:\\only\\var.json"}); raised = False
except RuntimeError:
    raised = True
check("L5 the helper raises RuntimeError for an unreadable .env", raised)
check("L5 a folder given as the .env path counts as no file (falls through, no crash)", T._configured_data_path(tmp, {"FINANCIAL_DATA_PATH": "D:\\v.json"}) == "D:\\v.json")

failed = sum(1 for s, _, _ in results if s == "FAIL")
print(f"\n{len(results) - failed}/{len(results)} passed" + (f", {failed} FAILED" if failed else ""))
if failed:
    for s, n, d in results:
        if s == "FAIL":
            print(f"  - {n}: {d}")
sys.exit(0 if failed == 0 else 1)