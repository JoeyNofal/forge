# FORGE — Completion Record
# (formerly "NEXUS SYSTEM v2" / "NEXUS 2.0" rebuild)

## Session 1 — Project Setup & Open Decisions

### Decided
1. **Project name:** FORGE — used for both the Claude Project and the
   Windows folder name.
2. **Old NEXUS SYSTEM keeps running day-to-day** during the rebuild.
   Youssef won't be chatting with agents much but will keep using the
   companion apps, so no full switch-over is needed — old and new run
   in parallel until FORGE agents are ready to take over.
3. **Tech stack: no change.** Python/FastAPI backend, Ollama for local
   models, Electron for the desktop shell all carry over as-is.
   Confirmed after comparing Ollama against alternatives (LM Studio,
   vLLM, llama.cpp) — Ollama remains the right fit for a single-user,
   single-machine, code-driven setup. ("Hermes" was clarified as a
   *model* that can run inside Ollama, not a competing runtime — not
   an architecture change.)
4. **Git repo:** set up now (JoeyNofal/forge on GitHub, public, empty)
   rather than waiting for Phase 1 — reasoned as "easiest," since
   Phase 0 already involves setting up `.env`/`.gitignore` at the same
   time.
   - IMPORTANT: real API keys must never be pushed to this repo —
     `.gitignore` must be in place from the first commit (Lesson #7).
5. **Testing rule confirmed with no exceptions:** every feature,
   including Phase 0's shared guardrail utility functions, gets at
   least one full L1-L5 test pass before anything is built on top of
   it.

### New features added to scope (not in the original Rebuild Plan)
6. **Instagram reel idea-extractor** — paste a reel link, the system
   downloads it (yt-dlp, public link only, no login, no automatic
   polling — manual/occasional use only to keep IG ToS risk low),
   transcribes speech (Whisper) and/or analyzes video frames, produces
   an idea summary, and NEXUS routes it to the right agent (recipe →
   FLAME, workout → ATLAS, car tip → DRIVE, etc.) and saves it to a
   running idea list.
   - Scoped as a **NEXUS** capability (NEXUS is the router/hub).
7. **Task scheduler / crontab** (recurring automated jobs, reminders).
8. **Expert / sub-agent spawning** (an agent can spawn a temporary
   helper sub-agent for a complex task instead of staying one flat
   conversation).
9. **Plugin/skill marketplace pattern** (a formal "install a new
   capability" system, vs. hand-building every capability directly
   into an agent like the original build did).
   - Decision: features 7-9 get built into **all 9 agents**, each
     during that agent's own Phase 1-4 build (not bolted on later).

### Research done
- Compared Ollama vs. LM Studio vs. vLLM vs. llama.cpp — Ollama
  confirmed as the right choice, no change.
- Cloned and reviewed 3 open-source reference projects for patterns
  (not for direct copy — reference only, per Youssef's "simplify into
  a feature list, pick what we want, rest stays reference" approach):
  - **QwenPaw** (agentscope-ai/QwenPaw) — validated the idea of
    keeping security/guardrail code in its own dedicated module
    rather than scattered per-agent (supports the Phase 0 approach).
  - **PyGPT** (szczyglis-dev/py-gpt) — plugin folder is a useful
    checklist of "companion app as plugin" ideas (task scheduler,
    file commands, multiple experts/personas, audio I/O).
  - **local-ai-personal-assistant** (tyspinky) — small, readable
    example of a memory layer implementation, useful reference for
    Lesson #2/#3 (memory labeling, filtered saving) once that phase
    starts.

### Standing rules for this project (reconfirmed)
- Claude does not create files — gives code/text in chat, Youssef
  creates the actual files in VS Code.
- No feature is "done" until it has a full L1-L5 test pass, in the
  same session it was built or the very next one.
- All shared guardrails from NEXUS_LESSONS_LEARNED.md apply by default
  to everything built, without needing to be asked for each time.

## Not yet decided / still open
- Phase 0 scope details (exact design of the keyword-matcher, memory-
  labeler, file-locker helpers) — not yet started.
- Whether to dig into additional reference repos beyond the 3 above
  (a few more were found in search but not yet cloned/reviewed).
- Reel idea-extractor: still needs the "how it's saved / what the idea
  list looks like" detail worked out before building.

  # FORGE — Completion Record
# (formerly "NEXUS SYSTEM v2" / "NEXUS 2.0" rebuild)

## Session 1 — Project Setup & Open Decisions

### Decided
1. Project name: FORGE — Claude Project name and Windows folder name.
2. Old NEXUS SYSTEM keeps running day-to-day during the rebuild
   (Youssef mainly uses the companion apps, not direct agent chat).
3. Tech stack confirmed no change: Python/FastAPI, Ollama, Electron.
   Ollama confirmed as the right runtime after comparing against
   LM Studio/vLLM/llama.cpp. ("Hermes" clarified as a model, not a
   competing runtime.)
4. Git repo: github.com/JoeyNofal/forge — public, set up in Phase 0
   rather than deferred to Phase 1.
5. Testing rule, no exceptions: every feature — including small Phase
   0 utility functions — gets at least one full L1-L5 pass before
   anything builds on top of it.
6. Bug-fix philosophy: patch the old NEXUS SYSTEM directly only when a
   bug is actively affecting daily use (done once: ASK_STOCK stale
   bridge). FORGE gets built correctly from scratch during its own
   phases — no porting patches over.

### New features added to scope
7. Instagram reel idea-extractor (NEXUS capability) — paste a link,
   download (yt-dlp, public/no-login/manual only, to keep IG ToS risk
   low), transcribe/analyze, route to the right agent, save to an idea
   list. Not yet built — still scoped for a later phase.
8. Task scheduler/crontab, expert/sub-agent spawning, plugin/skill
   marketplace pattern — to be built into all 9 agents, each during
   that agent's own Phase 1-4 build. Not yet started for any agent.

### Standing project rules
- Claude never creates files in this project — gives code/text in
  chat only, Youssef creates every file himself in VS Code.
- Every code fix is given as an explicit FIND block and REPLACE block
  — never prose description of a change.
- No feature is "done" until it has a full L1-L5 pass, same session
  or the next one.

---

## Session 2 — Phase 0: Shared Guardrail Functions

### Research
- Reviewed real old-system code (chat_streaming.py, nexus_tools.py,
  atlas_memory.py, atlas_tools.py, pending_tasks.py, agent_prompts.json,
  requirements.txt) — pushed to github.com/JoeyNofal/forge/reference/
  for permanent reference.
- Findings from the real code (not narrative — actual inspection):
  - File locking (Lesson #4) — already correctly implemented in
    pending_tasks.py and atlas_tools.py using FileLock.
  - Bridges (Lesson #1) — already correct for 6 of 7 agents via
    call_agent_bridge() → _collect_stream(). **ASK_STOCK was still
    using the old broken standalone bridge — a real, live bug.**
  - Keyword gates (Lesson #6) — confirmed still broken in all 5
    agents that have one (CIPHER, ASSET, ATLAS, DRIVE, CASE) — plain
    substring matching, exactly the old bug pattern.
  - Memory labeling (Lesson #2) — only ATLAS had the "background
    context" framing. CIPHER/ASSET/DRIVE/FLAME/CASE/PULSE did not.
  - Unfiltered memory saving (Lesson #3) — confirmed still live in
    atlas_memory.py.
- Cloned 3 open-source reference projects (QwenPaw, PyGPT,
  local-ai-personal-assistant) for architecture pattern ideas —
  reference only, no code copied directly.

### Built (all in forge/shared/)
- keyword_gate.py — word-boundary-safe keyword matching, fixes
  Lesson #6.
- memory_context.py — labels retrieved memory as background, fixes
  Lesson #2; is_memory_worthy() filter, addresses Lesson #3.
- file_store.py — locked read-modify-write JSON helper, standardizes
  the working FileLock pattern from Lesson #4.
- agent_topics.py — per-agent NON_TOPIC/INTENT keyword lists for
  CIPHER, ASSET, ATLAS, DRIVE, CASE (pulled and cleaned from the real
  old code).
- .env.example and .gitignore — set up from the start (Lesson #7).

### Live bug fixed (in the OLD NEXUS SYSTEM directly, per the bug-fix
philosophy above)
- ASK_STOCK now routes through _collect_stream(stream_stock, ...)
  instead of the old broken standalone bridge.

### Tested — Phase 0 CONFIRMED CLOSED
- L1 (static), L2 (smoke), L4 (sustained/concurrency — 10 simultaneous
  threads, zero data loss), L5 (extreme/breaking — corrupted JSON
  fails loudly, crash-mid-write doesn't corrupt original data) all
  passed on Youssef's real machine.
- L3 flagged as not yet meaningful — Phase 0 functions aren't wired
  into a live agent yet; real L3 happens once Phase 1 code actually
  uses them.

---

## Session 3 — Phase 1: CIPHER (core chat)

### Scope decisions
- Per-agent folder structure: forge/agents/<agent>/, not one giant
  file like the old chat_streaming.py.
- Real file-write/command execution: kept gated behind a NEXUS
  approval workflow (same safety pattern as the old system) — not
  built directly into CIPHER's direct chat. Not yet built (depends on
  NEXUS, Phase 2).
- Memory: deferred as its own tested increment — CIPHER's first build
  proves core chat correctness with zero memory involved.
- Model tier: hardcoded to Free Cloud (Gemini 2.5 Flash) for now —
  Local and Paid Cloud tiers deferred as their own increments.
- Web search: made conditional (CIPHER_SEARCH_TRIGGERS keyword list)
  instead of firing on every message like the old system did (same
  bug shape as Lesson #8's unconditional search call).

### Built
- forge/agents/cipher/prompt.py — CIPHER's existing JARVIS-voice
  personality prompt, carried over unchanged (4,480 characters,
  verified against the reference file).
- forge/agents/cipher/chat.py — stream_cipher(): keyword gate check,
  conditional web search, calls shared Gemini client, strips
  SAVE_FILE/RUN_COMMAND markers into a placeholder (since real
  execution isn't built yet). No memory persistence — caller owns
  history.
- forge/shared/web_search.py — SerpApi search with a WEB_SEARCH_FAILED
  marker, directly fixing Lesson #2's "phantom search" bug.
- forge/shared/model_client.py — Gemini streaming client. Provider
  role-name conversion ("model") isolated to one single function per
  Lesson #11. Fails loudly on a missing API key rather than silently
  depending on the SDK's own fallback (a real near-miss caught during
  testing — .env variable was named GOOGLE_API_KEY, code expected
  GEMINI_API_KEY; it "worked" by accident via a hidden SDK fallback
  until this was found and fixed).
- .env variable renamed to GEMINI_API_KEY to match; load_dotenv(...,
  override=True) added to model_client.py and web_search.py per
  Lesson #12.

### Real bugs caught and fixed during setup (VS Code / packaging, not
FORGE logic)
- Git/PATH and folder-location errors during initial repo setup —
  resolved.
- Python package import structure — imports originally written as
  `forge.shared.X` didn't match the real folder layout (repo root IS
  the forge folder, no nested forge/ subfolder) — fixed to `shared.X`
  / `agents.cipher.X`.
- Test script bug (not a chat.py bug): a "simulate API failure" L5
  test initially patched the wrong module reference and always passed
  vacuously — fixed to patch chat.py's own imported reference.

### Tested — CIPHER Phase 1 core chat CONFIRMED, L1 through L5
- L1/L2: 12/12 passed (mocked model/search, no real keys needed).
- L3 (real live APIs, Youssef's real keys): 5/5 real test cases
  correct — real working prime-check code, clean refusal on
  off-topic, old "workout program" substring bug confirmed fixed,
  real current web-search-backed answer (Python 3.14.7, verified
  independently as accurate), correct multi-turn history recall.
- L4: 100 sequential calls zero crashes/zero empty responses; 20
  simultaneous threads, zero cross-talk between concurrent calls.
- L5: empty message, 50,000-char message, unicode/emoji, None input,
  malformed history, and a simulated model/API failure all handled
  correctly — fails loudly where it should, never silently swallows
  an error or produces garbage output. Refusal gate re-verified intact
  after all extreme-input tests.

## Not yet decided / still open
- CIPHER's memory (save + retrieval) — next increment, not yet
  started.
- Whether to build CIPHER's memory now (closing out everything CIPHER
  can do solo) or move to Phase 2 (NEXUS) first — open question as of
  end of this session.
- NEXUS's approval workflow (Tier 1/2, gates real file-write/command
  execution) — not started, depends on Phase 2.
- Instagram reel extractor and the scheduler/sub-agent/plugin features
  — still scoped, not started for any agent.

  Session 4 — CIPHER Memory, Model-Tier Switching, Phase 2 Kickoff
Built and tested — CIPHER memory (Lesson #2/#3, deferred from Session 3)
shared/cipher_memory.py — ChromaDB storage, filtered saving (only decision/correction/preference/project_fact categories persist — fixes Lesson #3 directly). Embeddings run through Ollama (nomic-embed-text), not ChromaDB's default — decided for local-first consistency over the one-time-download convenience of the default.
agents/cipher/chat.py — inline MEMORY_SAVE marker in CIPHER's own response (no extra classification API call), retrieval only triggered when a message looks like it's referencing something past (CIPHER_MEMORY_TRIGGERS in shared/agent_topics.py). Also fixed a real live Lesson #2 gap found along the way: web search results weren't wrapped in the "background, may be outdated" label — now they are.
agents/cipher/prompt.py — added the MEMORY_SAVE marker instructions.
shared/memory_context.py — added project_fact to MEMORY_WORTHY_CATEGORIES.
Two real bugs caught in L5 and fixed: unbounded content length crashed Ollama's embedding call (fixed with a 2000-char cap + truncation), and an empty search query crashed ChromaDB indexing (fixed by short-circuiting to no results).
Tested — CONFIRMED CLOSED: L1/L2 mocked 21/21, L3 real end-to-end 6/6 (real Gemini + real Ollama embeddings), L4/L5 10/10 (20 concurrent saves, both real bugs above found and fixed here).
Built and tested — CIPHER model-tier switching (Local/Free Cloud/Paid Cloud)
shared/api_budget.py — ported from the old system's real proven dashboard/api_budget.py (rollover-forever $10/day cap, 50/80/90% warnings, hard stop, per-agent tier overrides) — but pointed at a completely fresh database (D:\Projects\forge\data\chat_history.db), deliberately not shared with the old NEXUS SYSTEM's tracker.
shared/model_client.py — extended with stream_ollama, stream_claude, and a stream_by_tier() router, ported from the old system's real proven chat_streaming.py. One deliberate deviation from the old code: Paid Cloud → Local fallback on a real API failure is now visible (yields a clear warning first), never silent — the old silent version was literally the Lesson #11 bug.
agents/cipher/chat.py — stream_cipher() now takes an optional model_tier param; None resolves to CIPHER's live default (paid_cloud, matching old-system precedent).
Tested — CONFIRMED CLOSED: L1/L2 mocked 22/22, L4/L5 8/8 (confirmed SQLite's own locking prevents lost updates under 20 concurrent budget writes — the Lesson #4 risk didn't materialize, but was actually checked rather than assumed), real L3 6/6 across all three tiers (real Ollama, real Gemini, real Sonnet 5 call — ~$0.013, balance moved $10.00 → $9.98686 — including memory+search still working correctly when routed through Paid Cloud).
CIPHER Phase 1 status: complete

Only remaining piece is real file-write/command-execution, which stays blocked on NEXUS's approval workflow (Phase 2) actually existing.

Phase 2 (NEXUS) — scoped, not yet built

Decisions made before any code was written:

Core chat first, same phased approach as CIPHER's Session 3 — tool detection (reminders/search/app-launch), the 8 agent-bridge keyword lists, the approval workflow, and the multi-step tool loop are all separate later increments, not built in one shot.
NEXUS's old bridge-detection keyword lists in reference/chat_streaming.py use plain substring matching (e.g. "swim", "vehicle") — confirmed as the same Lesson #6 bug shape CIPHER's keyword gate already fixed. Will need the same word-boundary treatment when bridges are actually built, not a straight port.
NEXUS's system prompt: carrying over the old NEXUS_PROMPT_DEFAULT (Alfred Pennyworth voice) unchanged for now, same precedent as CIPHER's prompt.py.
NEXUS gets model_tier wired in from day one (not hardcoded to one tier like CIPHER's Session 3 start) — trivial now since stream_by_tier already exists.
NEXUS's memory deferred as its own tested increment after core chat, same split as CIPHER.
Not yet decided / still open
Exact shape of NEXUS's core-chat increment (what stays in scope vs. gets deferred beyond what's listed above) — not yet worked out in detail.
Reel idea-extractor, task scheduler/crontab, expert/sub-agent spawning, plugin/skill marketplace — still scoped from Session 1, not started for any agent.
NEXUS's approval workflow (Tier 1/Tier 2) — not started; this is also what unblocks CIPHER's last remaining piece.

## Session 5 — Phase 2: NEXUS (core chat, memory, model-tier switching, bridges) + CIPHER real actions

### NEXUS Phase 2 — Core chat
Built: agents/nexus/prompt.py (NEXUS_PROMPT_DEFAULT, Alfred Pennyworth
voice, carried over completely unchanged — including its
reminder/app/file/bridge/record-keeping tool-command instructions,
which FORGE hasn't built processors for yet), agents/nexus/chat.py
(strip_unexecuted_action_markers() replaces every unbuilt marker type
with one clear placeholder before saving to history; web search fires
on nearly every message, matching the old system's real behavior, made
safe via shared/web_search.py's WEB_SEARCH_FAILED_PREFIX marker so a
real failure is never silently swallowed).

Decision: NEXUS's live default model tier changed from the old
system's paid_cloud to free_cloud.

Tested — CONFIRMED CLOSED, L1 through L5:
- L1/L2: 12/12 mocked.
- L3: real Gemini + real SerpApi — Alfred voice confirmed natural, real
  weather search hit a real South Bend-area PWS station and hedged
  appropriately on unclear data, SET_REMINDER/ASK_ASSET markers
  correctly stripped for history, no invented figures, multi-turn
  history recall correct.
- L4/L5: 100 sequential + 20 concurrent calls clean (including a
  NEXUS-specific per-call-search cross-talk check since NEXUS searches
  every message, unlike CIPHER); empty/50k-char/unicode/None all
  handled correctly; malformed history fails loudly with a clear
  KeyError (confirmed for real by fixing an initially-too-lenient
  mock); all 17 marker types stripped correctly at once.

### NEXUS Phase 2 — Memory
Decisions: 7 of 8 shared categories accepted (all except
financial_fact — ASSET's exclusive domain); retrieval fires
near-universally like search, not trigger-gated like CIPHER's; same
inline MEMORY_SAVE marker mechanism as CIPHER.

Refactor alongside this build: OllamaEmbeddingFunction +
OLLAMA_EMBED_URL/OLLAMA_EMBED_MODEL/MAX_MEMORY_CONTENT_CHARS extracted
out of shared/cipher_memory.py into new shared/ollama_embeddings.py
(Lesson #9 — merged while it was still just 2 files). shared/nexus_memory.py
built on top of the shared module — own ChromaDB collection, isolated
from CIPHER's per Lesson #3.

Real bug found and fixed: financial_fact's exclusion only lived in
chat.py's extractor, not in save_memory() itself — a direct call with
that category would have succeeded. Fixed by enforcing the exclusion
at the storage layer too (defense in depth).

Tested — CONFIRMED CLOSED, L1 through L5:
- L1/L2: 20/20.
- L3: 6/6 real Ollama embeddings + real Gemini — semantic search
  correctly ranked the relevant saved fact over an unrelated one, real
  response used retrieved memory unprompted with no trigger keyword
  present, a real $4,300 balance mention correctly routed to
  ASK_ASSET and never saved to NEXUS's own memory.
- L4/L5: 12/12 (11/12 first pass, one real gap — see above — found and
  fixed).

### NEXUS Phase 2 — Model-tier switching
Needed zero new code — stream_by_tier/record_usage were already
agent-generic from CIPHER's Session 4 build. Confirmed real
end-to-end (7/7): Local/Free Cloud/Paid Cloud all work, usage
correctly attributed to agent='nexus', memory+search still work when
routed through Paid Cloud.

### Scope expansion: CIPHER's real file-write/command-execution
Originally deferred to "Phase 2's approval workflow" — built now
since NEXUS exists, but SIMPLIFIED from the old system's tiered
permission model to ONE rule (Youssef's decision): approval required
ONLY for creating a file or running a command, nothing else, no
allow/deny command lists, no Tier 1/Tier 2 distinction.

Built: shared/pending_actions.py (generic locked JSON queue, reusable
by future agents, uses shared/file_store.py's Lesson #4 locking) +
agents/cipher/cipher_tools.py (propose_create_file/propose_run_command
create a pending action with zero real effect; approve_and_execute()
is the ONLY function that touches disk/runs a process; deny_action()).
agents/cipher/chat.py updated: SAVE_FILE/RUN_COMMAND markers now go
through extract_pending_actions()/strip_action_markers() (real,
proposes+waits for approval) instead of being placeholder-stripped.

Real race condition found and fixed: approve_and_execute() read
status, executed, then resolved — no atomic claim step, so two
near-simultaneous approvals of the SAME action could both pass the
pending check and both execute for real. Fixed with
claim_action()/finalize_action() (atomic claim before execution).
Confirmed under a real 20-thread race test: exactly one execution, 19
correctly blocked.

Real bug caught in review (not by a failing test): deny_action() was
left calling resolve_action() after that import got swapped for
claim_action/finalize_action — a NameError waiting to happen. Fixed by
keeping resolve_action imported alongside the new two.

Systemic bug found and fixed everywhere: on Windows, plain
open(f).read() defaults to cp1252, not UTF-8 — broke the instant
chat.py gained a ⏳ emoji. Fixed across every L1 static-parse test with
encoding="utf-8" explicitly (test_cipher_actions.py, test_cipher.py,
test_nexus.py, test_cipher_memory.py, test_nexus_memory.py).

Tested — CONFIRMED CLOSED, L1 through L5 (24/24, 9/9, 10/10 across the
tiers) — real file writes and real harmless commands, always against
throwaway temp paths in testing.

### NEXUS's ASK_CIPHER bridge
The only bridge built — CIPHER is the only other agent that exists.
Two trigger paths, matching the old system's real design: (1)
Python-side keyword pre-check (new shared/agent_topics.py
NEXUS_CIPHER_BRIDGE_KEYWORDS, word-boundary safe via
keyword_gate.py's contains_keyword — Lesson #6, the old system used
plain substring matching here) tells NEXUS's own model to write one
brief acknowledgment only; (2) fallback scan of NEXUS's own response
for a real ASK_CIPHER: line (backtick-guarded against mere mentions).
Either path calls agents.cipher.chat.stream_cipher() directly —
Lesson #1, no separate implementation.

Tested — CONFIRMED CLOSED, L1 through L5:
- L1/L2: 20/20 (both stream_by_tier and stream_cipher mocked to
  isolate NEXUS's own bridge logic).
- L3: 9/9 real end-to-end — both trigger paths routed to real CIPHER
  correctly; a real SAVE_FILE proposal surfaced through the bridge
  exactly like direct CIPHER chat, landed in CIPHER's own real
  pending-actions queue, and a real approval created the real file —
  Lesson #1 proven end-to-end, not just by design.
- L4/L5: 7/7 final (one real bug found and fixed along the way — see
  below).

Real cold-start race found via this test (not a mock artifact):
shared/nexus_memory.py's _get_collection() had no lock — 20 threads
hitting an uninitialized ChromaDB collection at once threw a real
AttributeError deep in ChromaDB's Rust bindings, never caught before
because every earlier test happened to warm the singleton sequentially
first. Fixed with double-checked locking (threading.Lock); identical
bug found and fixed in shared/cipher_memory.py too (Lesson #9 — same
code shape, same fix). Both re-confirmed under a real forced
cold-start test in their own memory L4/L5 suites, not assumed fixed by
similarity.

One flawed test assertion caught and fixed: a test checked NEXUS's raw
streamed text for "only the first ASK_CIPHER task," but that text
legitimately contains both lines verbatim (never live-stripped) — the
real check needed was what stream_cipher was actually CALLED with.
Fixed with a call-logging fake.

Real safety observation from testing (not a bug): when Joey doesn't
specify a path, CIPHER's real model picks one on its own — in testing
it picked a real path inside the actual D:\Projects\NEXUS SYSTEM\
folder. The approval step is what catches this.

Decision: conversational approve/deny (chatting with NEXUS to approve
a pending action) deferred to the future dashboard (Phase 5) — the
real gating is what mattered, and it's done. Item #3 (approval
workflow) considered DONE as-is.

### Phase 2 (NEXUS) status: COMPLETE
Core chat, memory, model-tier switching, bridge, and approval workflow
all done and fully tested L1-L5.

---

## Session 6 — Phase 3: ASSET (core chat + memory)

### Research
Pulled reference/asset_tools.py (9 real financial data-getter tools)
and reference/asset_memory.py — confirmed ASSET's prompt identical
between reference/agent_prompts.json and chat_streaming.py's
ASSET_PROMPT_DEFAULT (Walter White/Heisenberg voice, finance-only, no
tool/bridge markers of its own).

Real schema confirmed (financial-tracker-data.json — confirmed by
Youssef as the genuinely live/current source via LastWriteTime, not a
stale migration-export snapshot as first suspected): accounts, settings,
transactions, paychecks, creditScores, groceries, fixedExpenses,
fundsSubAccounts.

### Real bugs found in the old code (fixed during the build)
- NON_FINANCE refusal check and all live-data tool-selection keyword
  checks used plain substring matching (Lesson #6).
- Fetching live financial data was wrapped in a bare try/except: pass
  — a real Lesson #2/#12 violation.
- The old code's own comment claimed BREX was excluded from net worth,
  but the actual math never excluded it (comment was wrong, not the
  math) — confirmed with Youssef that BREX SHOULD count.
- Net worth math: cc/cc2 balances were silently skipped entirely
  regardless of sign; an overdraft on an ordinary account was also
  silently dropped. Both real gaps, not intentional.

### Real net-worth math, confirmed with Youssef
cc/cc2 sign is flipped (positive=liability/owed,
negative=asset/credit-in-favor); car_loan always a liability (abs());
BREX counts as a normal asset; an overdraft on an ordinary account now
correctly counts as a liability.

### Built
- agents/asset/asset_tools.py — all 9 tools ported and fixed: env-var
  FINANCIAL_DATA_PATH, load_data() now raises specific errors (missing
  file / mid-write-retry-once / real corruption) instead of silently
  returning None, fixed net-worth logic, search_financial_news removed
  entirely in favor of the already-tested shared/web_search.py
  (Lesson #9).
- agents/asset/prompt.py — ASSET_PROMPT carried over unchanged.
- shared/asset_memory.py — own category vocabulary (advice/goal/
  market/summary/conversation), NOT the CIPHER/NEXUS shared list; now
  uses shared/ollama_embeddings.py, fixing the old code's use of
  ChromaDB's default embedding function (a real gap for the one agent
  where local-first matters most); the ChromaDB cold-start-race fix
  (found the hard way in NEXUS/CIPHER) applied here from the start.
- agents/asset/chat.py — reuses Phase-0's ASSET_NON_TOPIC/ASSET_INTENT
  refusal gate, word-boundary-safe tool selection via new
  shared/agent_topics.py ASSET_TOOL_KEYWORDS dict, a real load-failure
  surfaced as an explicit context note instead of the old bare
  except:pass, narrow trigger-gated web search via new
  ASSET_NEWS_TRIGGERS (unlike NEXUS's near-universal search).

Confirmed as a hard rule: ASSET is permanently local-only (Ollama) —
stream_asset() has no model_tier parameter at all, unlike every other
agent, not even offered as a default.

### Two real false-refusal bugs found and fixed in ASSET_INTENT
1. "How much do I spend on food" would wrongly refuse ("food" is in
   ASSET_NON_TOPIC, nothing overrode it) — fixed by adding
   spend/spent/cost/grocery/groceries.
2. Found by an ACTUAL L2 test this session: "pay off the car loan"
   wrongly refused ("car" is in ASSET_NON_TOPIC/DRIVE's topic, nothing
   overrode it) — fixed by adding loan/car loan/car payment.

Both the same bug shape as the "workout program" example already
documented in agent_topics.py's own header.

### Real data quirk found during L3 (not a code bug)
carLoanMonthlyTarget and carFundTarget are two separate settings keys
representing the SAME real target ($1,500 — the car fund IS the
monthly car loan payment). A local model blurred them into "two
things, one needing correction" during a real L3 run. Confirmed with
Youssef as a genuine data redundancy — the real fix (consolidating the
schema) is out of scope, that's the separate Financial Tracker app.
Fixed within scope: get_account_settings() now explicitly states
they're the same target under two names; manually re-verified in a
follow-up real run, no longer described as two separate things.

Flagged as an ongoing consideration: ASSET's permanently-local design
makes it more prone to this kind of adjacent-number blurring than a
cloud model — worth periodically re-checking, not assuming this one
fix covers every future case.

### Tested — ASSET core chat CONFIRMED CLOSED, L1 through L5
- L1/L2: 25/25, synthetic data throughout.
- L3: 7/7 mechanical + manual read-through, real Ollama + real
  financial-tracker-data.json — real numbers correct, both
  false-refusal fixes hold under real load, correctly said "not broken
  down by category" instead of guessing a food-spending figure, real
  memory save+recall worked.
- L4/L5: 12/12, mocked — 100 sequential + 20 concurrent clean, net
  worth fully deterministic, empty/50k-char/unicode/None all handled
  (None fails loudly), malformed data degrades gracefully, real Ollama
  failure propagates rather than being swallowed.

### Tested — ASSET memory CONFIRMED CLOSED, L1 through L5
- L1/L2: 12/12 (fake embeddings) — one self-caught test bug (os.environ
  reassignment doesn't affect an already-imported module constant),
  fixed.
- L3: 4/4 real Ollama embeddings — real semantic ranking correctly
  favored the relevant memory over an unrelated one, multi-category
  saves all retrievable, a realistic full-length response saved and
  read back intact.
- L4/L5: 8/8 — real forced cold-start race test confirmed the lock
  (built in from the start here, unlike CIPHER/NEXUS where it was
  found after the fact) actually holds under real conditions.

Minor known gap, low real-world risk: save_conversation_turn(None,
None) doesn't crash but DOES save the literal string "Joey: None\n
ASSET: None" as real memory content. chat.py's only real call site
never passes None, so practical risk is low — flagged, not fixed.

### Phase 3 (ASSET) status: COMPLETE
Core chat and memory both fully closed L1 through L5.

## Not yet decided / still open
- Phase 4 build order confirmed (ATLAS, DRIVE, STOCK, FLAME, CASE,
  PULSE, one at a time) but no agent-specific decisions made yet.
- ATLAS is next — needs reference/atlas_tools.py and
  reference/atlas_memory.py confirmed current (both already exist in
  reference/ from Session 2's research; need to verify they're still
  accurate/complete before building against them).
- Instagram reel idea-extractor, task scheduler/crontab,
  expert/sub-agent spawning, plugin/skill marketplace — still scoped
  from Session 1, not started for any agent.
- Reel idea-extractor's "how it's saved" detail still not worked out.

## Session 7 — Phase 4: ATLAS (core chat)

Built: agents/atlas/prompt.py (Goggins prompt, unchanged, 2,786 chars,
verified against reference/agent_prompts.json), agents/atlas/atlas_tools.py
(read-only fitness data engine — env-var FITNESS_DATA_PATH, auto-creates
a starting file under a lock if missing, both old-ATLAS and Training
tracker data shapes tolerated, corrupt/mid-write files fail loudly or
retry once), agents/atlas/chat.py (stream_atlas() — word-boundary refusal
gate in Goggins voice, tightened "show my logged data" shortcut answered
directly with no model call, live data summary in context, trigger-gated
web search via shared/web_search.py, routes through stream_by_tier).
shared/agent_topics.py extended with ATLAS's trigger/history keyword
lists (word-boundary, Lesson #6).

Real fixes vs the old code: old plain-substring "how much/total/overall"
shortcut wrongly caught real coaching questions like "how much should I
bench" — now needs an explicit history phrase or a quantity+subject pair,
and never fires on advice or workout-report phrasing. Duplicate SerpApi
implementation in atlas_tools.py removed in favor of shared/web_search.py
(Lesson #9). Old code crashed on missing dates and printed raw Python
lists for weaknesses — every reader now shape-checks (Lesson #5).

Tested — CONFIRMED CLOSED, L1 through L5:
- L1/L2 (atlas_tools.py): 14/14 — prompt exact-match, no hardcoded old
  path or secret, mixed real-world shapes (old ATLAS + Training tracker,
  including the exact plain-string-exercise crash) never break a reader,
  corrupt JSON fails loudly, mid-write file recovers on retry, 20
  threads creating the file at once produce exactly one clean file.
- L1/L2 (chat.py): 15/15 — old "food"/"car"/"program" substring
  false-refusals confirmed fixed, history-question table correct,
  failed search passed through as a failure not hidden, history never
  mutated by the caller.
- L4/L5: 15/15 (mocked) — 100 sequential + 20 concurrent zero cross-talk,
  a simulated non-atomic tracker rewrite caught readers mid-write and the
  retry recovered every time (deliberately verified: disabling the retry
  made all 160 reads fail, confirming the test can actually catch this),
  20,000-workout file stayed fast and the prompt summary stayed bounded,
  empty/50k-char/unicode/None/malformed-history/regex-special-chars all
  handled, a real model failure propagates rather than being swallowed,
  deleted data file auto-recreates mid-session.
- L3: 10/10 real end-to-end (real Gemini, real SerpApi, real Ollama, one
  real Sonnet 5 call ~$0.017) — grounded, in-voice responses across
  coaching, empty-log honesty, refusal, direct data lookup, search-backed
  technique advice, real multi-turn recall of an injury and a stated
  goal, coaching through an unreadable data file, and all three model
  tiers. One non-blocking observation: the local-tier model sometimes
  prints its internal mode label ("PUSH MODE") as a literal heading —
  a model-behavior quirk, not a code bug, left as-is / fixed per Joey's
  call.

ATLAS Phase 4 core chat status: complete

## Session 8 — Phase 4: DRIVE (core chat)

Built: agents/drive/prompt.py (Clarkson prompt, unchanged, 1,946 chars,
verified against reference/agent_prompts.json — includes Joey's real
VIN, confirmed still current), agents/drive/drive_tools.py (read-only
vehicle data engine — env-var VEHICLE_DATA_PATH, auto-creates Joey's
real 2016 Honda Civic under a lock if missing, every reader shape-safe),
agents/drive/chat.py (stream_drive() — word-boundary refusal gate using
DRIVE's own prompt line, tightened "show my logged data" shortcut
answered directly with no model call, live data summary in context,
trigger-gated web search via shared/web_search.py, routes through
stream_by_tier). shared/agent_topics.py extended with DRIVE's
trigger/history keyword lists (word-boundary, Lesson #6).

Real fixes vs the old code: drive_tools.py had ZERO file locking on
vehicle.json — a real live gap, unlike pending_tasks.py/atlas_tools.py
which Phase 0 confirmed already had it. The old code indexed
vehicle['year']/vehicle['vin'] etc. directly and would KeyError on a
malformed or partial entry, and assumed the vehicles list always exists
and is non-empty — now fully shape-safe (Lesson #5). The old code
searched the web on EVERY message wrapped in a bare except: pass — a
live Lesson #2/#8/#12 phantom-search risk, now trigger-gated with
failures surfaced explicitly. Duplicate SerpApi implementation removed
in favor of shared/web_search.py (Lesson #9).

Tested — CONFIRMED CLOSED, L1 through L5:
- L1/L2 (drive_tools.py): 16/16 — prompt exact-match, VIN correct on
  auto-create, mixed real-world junk (non-dict vehicle entries, wrong
  types, missing fields) never breaks a reader, corrupt JSON fails
  loudly, mid-write file recovers on retry, 20 threads creating the
  file at once produce exactly one clean file, multi-vehicle handling
  correct (inactive vehicle ignored for the summary).
- L1/L2 (chat.py): 16/16 — old "code"/"program" substring false-refusals
  confirmed fixed, refusal message matches DRIVE's own prompt line,
  history-question table correct, failed search passed through as a
  failure not hidden.
- L4/L5: 15/15 (mocked) — 100 sequential + 20 concurrent zero cross-talk,
  a simulated non-atomic writer caught readers mid-write and the retry
  recovered every time, 20,000-entry file stayed fast and bounded,
  empty/50k-char/unicode/None/malformed-history/regex-special-chars all
  handled, a real model failure propagates rather than being swallowed,
  deleted data file auto-recreates mid-session.
- L3: 10/10 real end-to-end (real Gemini, real SerpApi, real Ollama, one
  real Sonnet 5 call ~$0.0135) — grounded, in-voice responses across
  advice, empty-log honesty, refusal, direct data lookup, real
  recall-search grounding, real multi-turn recall of a reported issue
  and correctly averaged MPG, advice through an unreadable data file,
  and all three model tiers. Note: a specific real recall claim (case 5)
  should be independently verified against NHTSA/Honda before acting on
  it — DRIVE grounds its answer in real search results, but a factual
  safety claim about a real VIN still deserves a manual check.

DRIVE Phase 4 core chat status: complete

## Session 9 — ATLAS increment (b): logging, approvals, extraction

Built (agents/atlas/): atlas_logging.py (validators + locked writers for
swim/gym/injury/injury-status-update; all fitness writes live here),
atlas_actions.py (approval gate: propose / approve_and_execute / deny /
list_pending; ids can be typed as a unique 6+ char start), atlas_extract.py
(whole-word trigger pre-filter, local gemma3:12b JSON extraction of Joey's own
message only, always ends in a proposal, never a save). shared/model_client.py:
new complete_ollama_json(). shared/agent_topics.py: ATLAS logging trigger lists.
ATLAS prompt unchanged; a separate format note stops the local model printing
"PUSH MODE" (verified over 4 real runs).

Decisions: nothing saves without approval (same queue pattern as CIPHER); FORGE
ATLAS writes only its own data file until switch-over; extraction always local;
"my shoulder is better now" updates the one matching open injury (never
guesses); photo scan deferred; workout template = own later increment
(single HTML page, phone, gym only, copy-paste back to ATLAS).

Real bugs found and fixed: (1) shared file_store returned the caller's own
default object, so the pending-actions queue could resurrect old actions;
(2) pending_actions readers didn't take the writers' lock (half-written reads
under 20 concurrent approvals); (3) invented defaults: unstated difficulty 5 /
duration 0 were being saved as real values — now null, shown as "not stated";
(4) extraction leaked injury soreness into the workout's "weaknesses";
(5) Phase 0 test checked for a leftover .lock file (a library detail) — replaced
with a test that proves update_json really blocks on a held lock.

Tested — CONFIRMED CLOSED, L1-L5: logging 26/26, actions 26/26, extraction
31/31 (mocked), real L3 14/14 twice with local Ollama, read for invented
numbers/dates/statuses; all earlier ATLAS suites and Phase 0 (35/35) and CIPHER's
queue tests still pass after the shared-code fixes.

## Session 10 — DRIVE (b), Parts 1–3a: logging, approval gate, resolve-all

Setup: pushed the DRIVE Tracker (Electron app) into reference/DRIVE Tracker (BACKEND_URL is 127.0.0.1, safe
to publish; two stray empty files "cd" and "npm" removed). Read the tracker, the old drive_tools.py writers
and the live vehicle.json shape before writing anything.

### Findings in the OLD code / tracker (not ported, fixed in FORGE)
- The tracker and the old agent disagreed on field names for the same file: upcoming service due
  (due_mileage/due_date vs next_due_miles/next_due_date), issue date (reported_date vs date_reported),
  issue severity (high/medium/low vs mild/moderate/severe). The tracker's Upcoming screen could not show
  due dates the agent wrote.
- Old log_maintenance reset the next-due schedule BACKWARDS when an older service was logged.
- Old wiper-fluid logging used the car's current mileage as an invented value.
- Tracker bugs, noted for Phase 5 (NOT fixed, tracker not rebuilt yet): preload.js calls drive-load-data /
  drive-save-data but main.js registers load-data / save-data; the tracker rewrites the whole vehicle.json
  with no locking (a real risk at switch-over).

### Decisions
- FORGE writes the TRACKER's field names; readers accept both naming conventions.
- Severity words: low / medium / high. performed_by: shop or diy ("dealership" counts as shop).
- Nothing saves without approval (same queue as CIPHER/ATLAS). Extraction is always the local model.
- Unstated mileage/cost/severity/performed-by are saved as null (0 = not stated). A missing or future date
  becomes today (EXCEPT Carfax history, see Session 12).
- A service logged for an OLDER date never rewinds the next-due schedule. Current mileage only goes UP from a
  service/fill-up; stating a mileage outright sets it even if lower (proposal shows a warning).
- MPG is worked out at approval from the nearest EARLIER fill-up by mileage (null if none/implausible).
- Proposal warnings (never blocking): a mileage UPDATE lower than current; any mileage more than 5,000 above
  current (MAX_JUMP_WARNING_MILES). A backdated service at a lower mileage does not warn.
- Resolving issues: one issue by id, or SEVERAL / ALL in one approved action (named in the proposal).
- Deleting/editing a wrong entry stays in the tracker for now.

### Built (agents/drive/)
- drive_logging.py: normalizers + locked writers (mileage, maintenance, fill-up, issue, issue status, bulk
  resolve). Every write is one locked read-modify-write; a failure writes nothing.
- drive_actions.py: the approval gate (propose / approve_and_execute / deny / list_pending; ids can be typed
  as a unique 6+ character start). Only approve_and_execute writes. Atomic claim, so two simultaneous
  approvals can never both save.
- drive_tools.py readers updated (both field names); brake_replacement display name.

### Tested — CONFIRMED CLOSED, L1-L5
test_drive_logging 39/39, test_drive_actions 30/30, test_drive_resolve_all 20/20 (a test-helper bug,
comparing a number with "i2", was found and fixed).

---

## Session 11 — DRIVE (b), Part 3b/3c: extraction, Python guards, chat wiring, brake reminder

### Decisions
- Extraction (drive_extract.py): a cheap whole-word pre-filter decides if the local model (gemma3:12b) is
  asked; the model sees ONLY Joey's own message plus his NUMBERED open issues (it answers with numbers,
  Python maps them to ids). Up to 3 things per message; a 4th, or a 2nd job in a service report, gets an
  explicit note. A mileage riding along with a service/fill-up goes on THAT record.
- Questions/advice never log; a problem report plus a question still logs the problem.
- "X is fixed": one named issue -> single proposal; several -> bulk; "everything's fixed / 100%" -> ALL open
  issues (Python decides "all", only a real JSON true counts). A service that clearly fixes an open issue
  gives TWO separate proposals (service + resolve), never duplicated.
- DRIVE's context note tells the model it cannot save/log/remember anything, to react briefly to routine
  reports, not to speculate, recommend a dealership, do arithmetic, or invent what other people said.
- DRIVE's open issues now appear in its data summary.
- DRIVE's prompt is UNCHANGED (Clarkson). Known limit: it still hardcodes the 2016 Civic and VIN, and the
  catchphrase "The dealership is the right call here" comes from the prompt itself. Part 4 (add/switch
  vehicle) was CANCELLED: there is only one car.
- Brake reminder (Part 3c): "brake replacement" is a real service type (wording variants such as brake pad
  replacement / brake repair map to it; lights, bulbs, fluid, noises do not) and restarts the brake-INSPECTION
  schedule (20,000 mi / 12 months). One approved "Brake Inspection, due today" entry sorts first on the
  tracker's dashboard until brake work is logged. Triggered by a fixed phrase (add a brake reminder / remind me
  about my brakes / remind me to check my brakes), no model call.

### Real bugs found by the REAL model (each fixed in PYTHON, not just the prompt)
Re-logged an already-open issue (duplicate guard, issue_match.py); resolved the wrong issue for "my light is
fixed" with two light issues (asks which); claimed brakes fixed a tire light (fix claims must share words);
wrote "dealership" as a shop name (generic shop words dropped, performed_by kept); leaked "100%" and
"Joey's question" into notes (prompt tightened); showed raw snake_case names (tidied); said "I'll have a
proposal generated" (note tightened).

### Built
drive_extract.py, issue_match.py (pure word matching), chat.py wiring (proposals appended AFTER the reply;
a crash in extraction becomes a visible note), shared/agent_topics.py DRIVE lists.

### Tested — CONFIRMED CLOSED
test_drive_extract 42/42, test_issue_match 9/9, test_drive_extract_guards 14/14, test_drive_chat_extract
16/16, test_drive_brakes 26/26; real L3 against local gemma 24/24 (read for exact numbers/dates).

---

## Session 12 — DRIVE (b), Parts 5–6: Carfax entries and the NHTSA recall check

### Part 5 — typed Carfax entries
One record per message typed in chat (the tracker already imports whole Carfax files). Stored as
source "carfax", performed_by "previous_owner" (matches the tracker's importer). The DATE MUST BE STATED
(never defaulted to today: history); no relative dates. They do NOT touch the next-due schedule or current
mileage. An identical Carfax record (same service/date/mileage) is refused. Tested: test_drive_carfax 25/25;
real L3 10/10 (missing and "last year" dates correctly refused).

### Part 6 — recall check (official NHTSA API)
- shared/nhtsa.py: api.nhtsa.gov recallsByVehicle (no key, standard library only, one network function).
  IMPORTANT LIMIT: keyed by make/model/YEAR, NOT by VIN. Real response shape verified on the machine
  (Count/Message/results; fields NHTSACampaignNumber, Component, Summary, Consequence, Remedy,
  ReportReceivedDate in DD/MM/YYYY -> shown as YYYY-MM-DD, parkIt). A FAILED lookup is never "no recalls".
- drive_recall.py: on any message with recall/recalls/recalled, the active vehicle's year/make/model come
  from the vehicle FILE; DRIVE's model gets a labeled block (or a "lookup failed, do not guess" note).
  After the reply: a FIXED Python reminder ("covers ALL <year> <make> <model> vehicles, not your VIN
  specifically... check your VIN at nhtsa.gov/recalls") because the real model ignored the caveat; then an
  offer to save a dated snapshot — ONLY if the list changed since the last saved one, approval required.
  Snapshots go in vehicle["recalls"] (a list; older text-style entries are never touched); the last 10 NHTSA
  snapshots are kept; a snapshot for a different vehicle, or a repeat of the last one, is refused.
- Remaining text cut at WORD boundaries (a real phone number was being cut in half).
- The web search on "recall" still runs as before.

### Tested — CONFIRMED CLOSED
shared test_nhtsa 26/26; test_drive_recall 29/29; real L3: NHTSA 7/7, end-to-end recall 4/4.

---

## Session 13 — DRIVE (c): permanent memory

### Decisions (Joey's)
Six categories only: decision, preference, correction, goal, plan, project_fact (money is ASSET's, workouts
ATLAS's). Memories come ONLY from Joey's own words (never DRIVE's replies), picked out by the local model
after DRIVE's reply, saved AUTOMATICALLY with a visible "Remembered: ..." line. Logged data (mileage,
services, fill-ups, issues, recalls, Carfax) is never copied into memory. Recall on every question except
"show me my logged data" and refusals (top 3, relevance cutoff, labeled "background, may be outdated").
List and forget commands wanted (forget always via approval). Started EMPTY; the old NEXUS SYSTEM DRIVE memory
was left untouched (it saved every turn and DRIVE's own advice: the Lesson #3 anti-pattern).

### Built
- shared/drive_memory.py: own ChromaDB collection "drive_memory", cosine distance, Ollama embeddings, memory
  folder D:\Projects\forge\memory\drive (gitignored). Facts only (max 500 chars, refused not cut). Duplicates
  are refused under a lock; delete_memory / delete_memories.
- agents/drive/drive_remember.py: pre-filter phrases (I always / I prefer / I decided / I'm planning / from
  now on / remember / actually...), local extraction, Python guards (category list, no money, no workouts, no
  past-tense logged events unless a habit/plan word is present, max 3 with a note about the rest), recall
  block (a stored fact cannot fake the block's end marker). A statement with no signal phrase is not picked up
  (say "remember that ...").
- agents/drive/drive_memory_commands.py: "what do you remember?" answered with NO model call (numbered, newest
  first, category/date/6-char id, max 20); "forget <description | id | that | everything>" ALWAYS a proposal
  through drive_actions; "forget everything" deletes exactly the memories existing when it was proposed;
  ambiguous targets (equal meaning OR his exact words fit several memories) ask which, never guess; everyday
  phrases ("forget it", "I forgot", "don't forget") are not commands.

### Calibrated from REAL nomic-embed-text distances (not guessed)
Relevance cutoff 0.50 (related questions' best match <= 0.44, unrelated >= 0.557). Duplicate rule: identical
words always a duplicate; embedding duplicate only at <= 0.005 AND identical numbers, because a CHANGED fact
(0W-20 -> 5W-30) measured only 0.041 apart and would have been swallowed (stale fact kept). Forget cutoff 0.52
(unrelated 0.554, worst legitimate 0.493). Env overrides: DRIVE_MEMORY_PATH, DRIVE_MEMORY_MAX_DISTANCE,
DRIVE_MEMORY_DUPLICATE_DISTANCE.

### Real bugs found
A list/dict category crashed the filter (unhashable type); the real model wrote the CATEGORY into "kind"
(Python now salvages only the fact it actually gave); a planned road trip was missed until the prompt said
plans include trips/purchases; "forget the Civic" guessed one of two memories (now asks).

### Tested — CONFIRMED CLOSED
shared test_drive_memory 30/30; test_drive_remember 33/33; test_drive_memory_commands 31/31; real L3: store
6/6, remember 6/6, commands 8/8. Whole DRIVE regression green (test_drive 16, tools 16, l4_l5 15, logging 39,
actions 30, resolve_all 20, extract 42, issue_match 9, guards 14, chat_extract 16, brakes 26, carfax 25,
recall 29, remember 33, memory_commands 31).

### DRIVE status: COMPLETE (core chat, increment (b), increment (c))
Whole-suite command (skips the real-model _l3 files):
  Get-ChildItem agents\drive\test_*.py | Where-Object { $_.BaseName -notlike "*_l3" } | ForEach-Object {
  "== " + $_.BaseName; python -m ("agents.drive." + $_.BaseName) 2>&1 | Select-String -Pattern "passed|FAIL" }

---

## Standing project rules (reconfirmed this stretch)
- Claude never creates files; every change is a FIND block and a REPLACE block (or a whole new file pasted).
- Nothing is "done" until a full L1-L5 pass; real-model (L3) output is READ, not just counted.
- Wherever a real model ignored a rule, ENFORCE it in Python (guards), then re-test.
- Older chat tests are kept hermetic by stubbing the newer chat steps (extraction, recall, memory).

## Not yet decided / still open
- NEXT per plan: ATLAS workout template (single HTML page, phone, gym only, copy-paste back to ATLAS), then
  STOCK, then FLAME, CASE, PULSE (Phase 4 order), then Phase 5 dashboard/companion apps, Phase 6 voice/mobile/
  Autonomous Build System.
- BACKLOG (requested, not designed): ATLAS tracks macros (calories, protein, ...) from food PHOTOS; each
  estimate shown (with a range) and saved only after approval; later FLAME (halal-only) builds a healthy diet
  from the history. Depends on ATLAS's deferred photo scan and on FLAME existing.
- CONSOLIDATION refactor (small, tested) before STOCK: the same normalizer helpers exist in atlas_logging.py
  and drive_logging.py; the approval-gate skeleton exists in atlas_actions.py and drive_actions.py;
  drive_remember.py imports the private _parse_model_json/ExtractionError from drive_extract.py.
- Phase 5 tracker fixes: the preload/main channel-name mismatch; locking (or switch the tracker to go through
  FORGE) before switch-over; chat-based edit/delete of a wrong log entry (today: the tracker's own delete).
- Conversational approve/deny (approving a pending action by chatting) still deferred to the dashboard.
- Reel idea-extractor, task scheduler/crontab, expert/sub-agent spawning, plugin/skill marketplace: still
  scoped from Session 1, not started for any agent.
- DRIVE's local-tier replies still invent colourful flourishes in Clarkson's voice (forum posts, brand
  claims); the context note now forbids it, but every claim about the car should still be sanity-checked.

# FORGE — Completion Record, Session 14
*(consolidation refactor, unit fixes for ATLAS and DRIVE, STOCK decisions. Paste this into the Completion Record file.)*

## Session 14 — Consolidation refactor, unit fixes, STOCK decisions

### Decided (Joey's)
1. **Order:** consolidation refactor first, then the ATLAS workout template, then STOCK.
2. **Refactor scope:** fix all three duplications, move the approval gate to ONE shared module, and also re-point CIPHER at it.
3. **STOCK, decided before any code:**
   - It writes to its own FORGE pantry file until switch-over (like ATLAS and DRIVE).
   - Routine pantry and grocery changes save DIRECTLY, with a visible "Logged: ..." line, and no approval queue.
   - STOCK's image/photo scan is deferred until image upload exists.
4. **Standing rule (new):** whenever a bug is found, fix it immediately, even in an already-closed feature.
5. **ATLAS unitless weight:** a weight given with no unit ("at 50") is taken as POUNDS and shown "(unit assumed)" on the proposal.
6. **ATLAS injury severity:** the default "mild" when unstated is left as-is for now. Revisit later.
7. **DRIVE:** the redundant "couldn't tell which open problem you mean" note (it can appear alongside a service proposal) is left as-is.
8. **DRIVE unitless values:** a unitless mileage or fuel amount is simply miles/gallons, with NO "(unit assumed)" label. This was Claude's design call, stated at the time and not objected to. Reasoning: nothing the model guesses can reach the number any more, unlike ATLAS where the shown unit was itself an assumption. Adding the label is a separate small step if wanted.

### Baseline at the start
A full regression run found three stale tests, all fixed (test-only, no product bug):
- `test_nexus` and `test_nexus_l4_l5` still expected the old stripper to remove ASK_CIPHER, which has been a real bridge since Session 5 (handled by `strip_bridge_markers`).
- `test_cipher_l4_l5` still faked `stream_gemini` instead of `stream_by_tier` (stale since Session 4).

### Built and tested

**Part A: shared approval gate** (`shared/action_gate.py`)
- One `ActionGate(agent_name, display_name, describe, handlers)`: `propose`, `find_action` (full id or unique 6+ char start), `approve_and_execute` (atomic claim, handler returns `(ok, message)`), `deny_action`, `list_pending`.
- A buggy `describe()` can never break deny or list. A handler returning junk is recorded FAILED. An unknown action type is refused at propose time.
- `shared/test_action_gate.py`: **24/24**.

**Part B: ATLAS onto the gate** (`atlas_actions.py` with `_run_*` handlers). Two static checks in `test_atlas_actions` were re-pointed. **26/26**.

**ATLAS unit fix** (real L3 found "incline press at 50" saved as `weight_lbs: 110.23`: the local model assumed kg and did the multiplication itself, because the prompt said "convert kg to pounds")
- The model now reports `weight` exactly as said plus `weight_unit` ONLY if Joey wrote one. PYTHON converts (kg × 2.20462, meters × 1.09361). Same for swim `total_distance` / `distance_unit`.
- A unitless weight is taken as pounds, and a unitless swim distance as yards. Both are flagged by a proposal-only `units_assumed` list, which is NEVER saved. The exercise record shape is unchanged: `weight_lbs`.
- The proposal now shows the weights: `; weights: bench press 135 lbs, incline press 50 lbs (unit assumed)`.
- `atlas_extract._enforce_stated_units`: a unit the model reports survives only if Joey's own message contains a word of that unit family. Real L3 showed the model copying "lbs" from the example shape, and it could just as well guess "kg". Known residual: this check is per message, not per exercise.
- Older keys (`weight_lbs`, `total_distance_yards`) still work, unflagged.
- `agents/atlas/test_atlas_units.py` (new): **34/34**. Real L3: unitless lines are flagged, a written "lbs" is not.

**Part C: DRIVE onto the gate**
- `drive_actions.py` now has 11 `_run_*` handlers plus the gate.
- Six static checks were re-pointed in `test_drive_actions` (x2), `test_drive_recall`, `test_drive_brakes`, `test_drive_carfax`, `test_drive_memory_commands` and `test_drive_resolve_all`.

**DRIVE unit fix** (same bug class: `drive_extract.py` told the model "Convert units: liters to US gallons, km to miles")
- `agents/drive/drive_units.py` (new, pure): unit words and the two conversion factors (0.264172 L→gal, 0.621371 km→mi). It exists because `test_drive_extract` forbids importing `drive_logging` into `drive_extract`.
- `drive_logging.py`: `_odometer()` converts km to miles, and `_fuel_gallons()` converts liters to gallons. Both work for mileage, maintenance, fill-up and Carfax (Carfax inherits maintenance's). Clean records carry no unit keys, so re-checking at approval never converts twice.
- The prompts now say NEVER convert. They carry `mileage_unit` and `fuel_amount` / `fuel_unit`, and ask for price per gallon only (never per liter).
- `drive_extract._enforce_stated_units`: same guard as ATLAS.
- **Extra gap found and fixed:** `shared/agent_topics.py` had no km words in `DRIVE_MILEAGE_WORDS` and no liter words in `DRIVE_FILLUP_WORDS`, so "my car has 80,000 km on it" was silently ignored. They are now added.
- `test_drive_units`: **22/22**. `test_drive_units_l3` (new, real local model): **9/9**. Read: 80,000 km → 49,710 miles; "filled up 40 for $50" stays 40 gal at $1.25 (the guessed-unit trap holds); 20 L → 5.28 gal.

**DRIVE "100%" notes leak** (a real L3 slip after the prompt edit: the model copied "it's at a 100%" into the service notes)
- Enforced in Python: `_without_percent_notes()` in `drive_extract` drops notes with a % sign, for both service and Carfax entries.
- 4 tests were added to `test_drive_extract_guards` (**18/18**). Its fake `kind_of()` was also taught the Carfax prompt (it predated Carfax).

**Part D: CIPHER onto the gate** (`cipher_tools.py`: `_run_create_file` and `_run_command`)
- Behaviour changes, all accepted:
  1. Short ids now work.
  2. REAL BUG FIXED: `deny_action` never checked whose action it was.
  3. REAL BUG FIXED: a command exiting non-zero was recorded "executed" whenever it printed anything. It is now FAILED with `Command failed (exit code N): ...`.
  4. `list_pending()` was added.
- `agents/cipher/test_cipher_gate.py` (new): **16/16**.

**Part E: shared normalizers** (`shared/normalizers.py`: `num`, `text`, `str_list`, `date_or_today`, `require_dict`, `MAX_TEXT`, `MAX_LIST`)
- The copies in `atlas_logging` and `drive_logging` had drifted; DRIVE's were the better ones and were adopted.
- Fixes for ATLAS: strings like "1,500" or "$30" are now numbers (they were silently "not stated"), and a dict is no longer saved as its Python repr.
- Both logging files import them under their old private names via `import ... as _num`, so every call site and test is unchanged.
- `shared/test_normalizers.py`: **14/14**.

**Part F: shared JSON-parse helper** (`shared/model_json.py`: `ExtractionError`, `model_call_failed`, `parse_model_json`)
- It replaced identical copies in `atlas_extract` and `drive_extract`, plus `drive_remember`'s reaching into drive_extract's privates.
- A 100,000-level-deep model answer is now a typed `ExtractionError`, not a raw `RecursionError`.
- The model CALL stays inside each extractor, because many tests replace `complete_ollama_json` on that module.
- `import json` was removed from both extract files.
- `shared/test_model_json.py`: **11/11**.

**The consolidation refactor is fully closed (Parts A to F).**

### Full regression baseline (all non-L3 suites, as of end of session)
- **shared:** action_gate 24, normalizers 14, model_json 11, phase0 35, phase0_l4_l5 9, model_client 22, model_client_l4_l5 8, asset_memory 12, asset_memory_l4_l5 8, drive_memory 30, nhtsa 26.
- **ASSET:** asset 25, asset_l4_l5 12.
- **ATLAS:** atlas 15, actions 26, extract 31, l4_l5 15, logging 26, tools 14, units 34.
- **DRIVE:** drive 16, actions 30, brakes 26, carfax 25, chat_extract 16, extract 42, extract_guards 18, l4_l5 15, logging 39, memory_commands 31, recall 29, remember 33, resolve_all 20, tools 16, units 22, issue_match 9.
- **CIPHER:** cipher 12, actions 24, actions_l4_l5 10, gate 16, l4_l5 10, memory 21, memory_l4_l5 11.
- **NEXUS:** nexus 12, bridge 20, bridge_l4_l5 7, l4_l5 13, memory 20, memory_l4_l5 13.

Whole-suite command, run from `D:\Projects\forge` (it skips the real-model `_l3` files):
```
Get-ChildItem -Recurse -Filter "test_*.py" agents,shared | Where-Object { $_.BaseName -notlike "*_l3" } | ForEach-Object { $mod = ($_.FullName.Substring((Get-Location).Path.Length+1) -replace '\\','.' -replace '\.py$',''); "== $mod"; python -m $mod 2>&1 | Select-String -Pattern "passed|FAIL" }
```
Real-model (L3) smoke files kept green this session: `agents.atlas.test_atlas_extract_l3` (14/14), `agents.drive.test_drive_extract_l3` (24/24), `agents.drive.test_drive_units_l3` (9/9), `agents.drive.test_drive_remember_l3` (6/6), `agents.drive.test_drive_carfax_l3`, `agents.drive.test_drive_recall_l3`, `agents.drive.test_drive_memory_commands_l3`, `agents.cipher.test_cipher_actions_l3` (9/9), `agents.nexus.test_nexus_bridge_l3` (9/9).

### Files new or changed this session (commit and push if not already done)
- **New:** `shared/action_gate.py`, `shared/test_action_gate.py`, `shared/normalizers.py`, `shared/test_normalizers.py`, `shared/model_json.py`, `shared/test_model_json.py`, `agents/atlas/test_atlas_units.py`, `agents/drive/drive_units.py`, `agents/drive/test_drive_units.py`, `agents/drive/test_drive_units_l3.py`, `agents/cipher/test_cipher_gate.py`.
- **Changed:** `agents/atlas/atlas_actions.py`, `atlas_logging.py`, `atlas_extract.py`, `agents/drive/drive_actions.py`, `drive_logging.py`, `drive_extract.py`, `drive_remember.py`, `agents/cipher/cipher_tools.py`, `shared/agent_topics.py`, and the existing tests whose static checks were re-pointed (see Parts B, C and the guards fix above).

### Findings to remember
- **Prompt edits ripple.** Editing the shared rules at the top of DRIVE's prompts also changed behavior in unrelated prompts (the "100%" leak, an extra note). After ANY prompt edit, re-run the real-model L3 files, and enforce what matters in Python, not just in the prompt.
- **Real-model quirks, now enforced in Python:** the local model copies units from the prompt's example shape, can guess units nobody stated, and sometimes ignores "never put percentages in notes". Do arithmetic and unit logic in Python only.
- **Safety observation (not a bug):** when Joey gives no path, CIPHER's real model picks one on its own. In L3 it picked a path inside the old `D:\Projects\NEXUS SYSTEM\dashboard\` folder. Approval is what protects that folder. Check for stale proposals with: `python -c "from agents.cipher import cipher_tools as c; print(c.list_pending())"`, and deny any that point into the old folder.
- **DRIVE known limit, unchanged:** the local-tier replies still invent colourful Clarkson flourishes and catchphrases ("The dealership is the right call here" comes from the prompt). Sanity-check any factual claim about the car (for example "it's what Honda specifies").
- **Claude's own miscounts this session:** several test counts were predicted wrong and corrected from real output. Trust the real counts above.

### Not yet applied by Joey
- Pylance warning in `agents/cipher/test_cipher_gate.py` (cosmetic, the test passes): on the line `out = fn(bad)`, add `  # pyright: ignore[reportArgumentType]`.

### Not yet decided / still open
- **NEXT: the ATLAS workout template** (single HTML page for the phone, gym only, copy-paste back to ATLAS). Claude asked five questions that Joey has NOT answered yet:
  1. Which fields to fill in at the gym per exercise (name, sets, reps, weight, notes, rest timer, how it felt?), and should it also log swims or be gym only?
  2. Should the page remember a saved list of usual exercises and last time's weights (needs phone storage), or be an empty form each visit?
  3. What does the copy-paste output look like? Suggestion: one plain sentence like "I did chest today. Bench press 3 sets of 8 at 135 lbs, incline dumbbell press 3x10 at 50 lbs", with the unit always included so "(unit assumed)" never appears.
  4. How does the page get onto the phone (send the file to himself, host it, or serve it from the laptop on the home network)?
  5. Must it work with no signal at the gym (assumed yes)?
- **THEN: STOCK**, per the decisions above. It needs `reference/stock_tools.py` (and `reference/stock_memory.py` if any) read and confirmed current first. `reference/stock_tools.py` points at the live `D:\Projects\NEXUS SYSTEM\data\pantry.json`, but FORGE's STOCK uses its own fresh pantry file. Its image feature (`extract_pantry_items_from_image`) is deferred. The FLAME ASK_STOCK bridge comes later with FLAME.
- **Remaining Phase 4 order:** STOCK, FLAME (halal only, checks STOCK first), CASE, PULSE.
- **ATLAS (c) memory** has not been built. ATLAS has core chat and logging only. A photo scan for ATLAS is deferred.
- **ATLAS injury severity default** ("mild") revisit later (see Decided #6).
- **BACKLOG (requested, not designed):** ATLAS tracks macros from food PHOTOS, shown with a range and saved only after approval. FLAME later builds a halal diet from that history. It depends on ATLAS's photo scan and on FLAME existing.
- **Phase 5 tracker fixes** (DRIVE Tracker): the preload/main channel-name mismatch, and locking (or going through FORGE) before switch-over. Chat-based edit/delete of a wrong log entry is also wanted.
- **Conversational approve/deny** (approving a pending action by chatting) is still deferred to the dashboard (Phase 5).
- **Still scoped from Session 1, not started for any agent:** reel idea-extractor (its "how it's saved" detail is still undecided), task scheduler/crontab, expert/sub-agent spawning, plugin/skill marketplace.
- **Possible small step:** add the "(unit assumed)" label to DRIVE too, if Joey wants it.

### Standing project rules (reconfirmed)
- Claude never creates files or runs commands to edit the project. It gives code and text in chat, and Joey creates every file himself in VS Code. (Reading and cloning the repo with bash is allowed.)
- Every change is given as a FIND block and a REPLACE block (or a whole new file pasted).
- Nothing is "done" until a full L1-L5 pass. Real-model (L3) output is READ, not just counted.
- Wherever a real model ignored a rule, ENFORCE it in Python (a guard), then re-test.
- Whenever a bug is found, fix it immediately.
- Claude asks questions in ONE numbered list, plain (no multiple-choice cards), before writing code.
- Older chat tests are kept hermetic by stubbing the newer chat steps (extraction, recall, memory).

# FORGE — Completion Record, Session 15
*(ATLAS workout template 1a→3c, exercise library, setup interview, programs, progression rules; research on existing agent projects; legion + HEAL decisions; final roadmap. Last commit pushed: 2d856e4 on main. Paste this into the Completion Record file.)*

## 0. Where things stand
- **ATLAS** now has: the filled-in-workout paste flow (block reader, approval, coaching reply), chat approve/deny for every proposal, an exercise library with Gemini-drafted how-tos, a first-time setup interview + training profile, program templates with rotation tracking, and progression rules (`next weight`).
- **NEXT BUILD: 3d — the plan builder + `next workout`** (design agreed in section 7). After it: phone page, history analysis.
- Everything below is CLOSED at L1–L5 on Joey's real machine unless marked otherwise.
- Joey has not yet reported hands-on try-outs in the real chat of: `atlas setup`, `my program`, `set next day`, `next weight`, `draft exercise`, pasting a real filled-in block. Ask for his impressions early next chat (wording, order, anything missing).

## 1. Standing rules (reconfirmed or new this session)
- Claude never creates files in his folder or runs commands there. Code is given as **FIND / REPLACE blocks** or whole new files. Joey wants **exact copy-paste steps** (PowerShell, from `D:\Projects\Forge`).
- Questions come in **ONE numbered list**, plain (no cards); he answers with a matching list.
- Nothing is done until a full L1–L5 pass; real-model (L3) output is READ, not just counted; counts come from his real output.
- Where a real model ignored a rule, ENFORCE it in Python, then re-test. Bugs found are fixed immediately, even in closed features.
- **NEW (he said YES): Claude tests new code in its own private sandbox copy first** (clone of the GitHub repo; mocked tests only; short output; never his folder; code still handed over as text). The sandbox only sees what he has PUSHED, so he must commit/push after every green increment.
- Sandbox recipe: `git clone https://github.com/JoeyNofal/forge.git`; `pip install --break-system-packages filelock google-genai anthropic ollama google-search-results pyright`; apply edits with a script that asserts each FIND matches exactly once; run the ATLAS regression; run `python3 -m pyright <files>` (his editor is Pylance, he hates warnings, so aim for 0 errors); compare old vs new behaviour with `git worktree`. In the sandbox only, `shared/test_model_json` fails because `chromadb` is not installed (passes on his machine).
- He is token-aware: keep sandbox output short, never dump the whole regression.
- License rule for borrowing code (accepted): check each repo's LICENSE before copying. MIT/Apache = copy with credit (keep author name + license text, keep a THIRD_PARTY_NOTICES file). GPL/AGPL = would force FORGE's license (the repo is public). NO license = ideas only, re-implement.
- He accepted: Claude is not a lawyer; legal/financial/medical answers are information, not advice.

## 2. What was built (files, behaviour, tests)
All under `agents/atlas/` unless noted. Counts are from his real runs at commit 2d856e4.

**1a `workout_block.py` + `test_workout_block.py` (33)** — pure reader of the text block the phone page will copy back.
- Format (v1), never typed by hand:
  FORGE WORKOUT LOG v1 / Title: / Date: / Unit: lbs|kg / (optional) Program: / Day: / then `## Section` headers (Warmup, Cooldown or any muscle-group name), per exercise: `Exercise:`, `Prescribed: 2x10 | weight: 10 lbs | rest: 2 min | target RPE: 7`, `Set 1: 10 reps | 10 lbs` (or `30 sec |`, or `| bodyweight`), `RPE:` (the player's own), `Notes:` (may run onto more lines).
- Keywords count only at line start followed by a colon. Empty set rows = skipped (never 0). Unitless weight = lbs, flagged "(unit assumed)". Bad lines become warnings. Limits: 20,000 chars, 10 sections, 30 exercises/section, 30 sets.
- Program:/Day: header lines are optional (3b). They are ignored with a warning after the first section.

**1b saving: `atlas_logging.py` (normalize_workout_block, log_workout_block, is_duplicate_workout_block), `atlas_actions.py`, `test_workout_log.py` (30)**
- A saved workout (type gym, source workout_block) has: title, date, `exercises` (main lifts), separate `warmup` and `cooldown` lists, `skipped` names, per-exercise `section`, `rpe`, `set_details` [{set, reps, seconds, weight_lbs, bodyweight}], `prescribed` {sets, reps, seconds, weight_lbs, bodyweight, rest_seconds, target_rpe}, `block_hash` (duplicate fingerprint), optional `program`/`program_day`.
- Old fields kept for the Training tracker: `sets` = completed sets, `weight_lbs` = heaviest set, `reps` = that set's reps. kg converted to lbs in Python (×2.20462). Notes never become injury entries. Exercises with no filled sets are listed as skipped.
- Duplicate guard: the same finished workout pasted twice saves once (checked at proposal and again at save). A block WITHOUT tags keeps fingerprint `5f7ba90a82c32da0` (pinned in a test, proven identical before/after the tag change).
- Approving a TAGGED workout appends "Next in your push / pull / legs program: Pull."

**1c-i chat approve/deny + paste handling (`chat.py`, `test_atlas_chat_workout.py` 32)**
- Whole-message commands only: `approve ab12cd34` / `deny ab12cd34` (first 6+ chars of the id) / `pending`. After an approval the SHORT id says "No pending action found"; the full id says already executed (safe, never re-runs).
- Pasting a block (header FORGE WORKOUT LOG) is handled BEFORE the refusal gate (a note like "ate food" can never get it refused): reply = proposal + approve line, then coaching.

**1c-ii coaching (`workout_coach.py` 24 tests; `shared/agent_topics.py` gained ATLAS_NOTE_DISCOMFORT_WORDS)**
- Python builds FACTS (prescribed vs done per exercise) and "things to ask Joey about" (skipped, fewer sets, reps/seconds below prescription, heaviest set below/above prescribed weight, RPE 2+ off target, discomfort words in notes like click/pain/hurts/sharp). The model only puts it in words (Goggins voice, ~100 words, ≤2 questions about those items, no new plan, no diagnosis).
- Real models ignored the rules, so the reply is collected whole and cleaned in Python: max 2 questions, none if nothing flagged, sentences with numbers not in the facts dropped, "saved/logged" claims dropped. The model no longer sees "none logged" lines or the word FLAGS. Known small gap: number WORDS ("two reps short") are not checked, only digits. Gemini replies read better than local gemma ones. The pasted block itself is never forwarded to the model.

**2a `exercise_library.py` (30 tests)** — one locked file `data/exercise_library.json`. Entry: name, aliases, steps, primary_muscles, secondary_muscles, common_mistakes, equipment, status (ai_drafted | reviewed), id, created_at, reviewed_at. Names match exactly after tidying (case, spacing, punctuation, DB/BB/KB spelled out); no fuzzy guessing; a name that would point at two entries is refused. New entries are ALWAYS ai_drafted; only an approved `reviewed <name>` marks reviewed. Proposals SHOW the whole how-to before approval.
**2b-i `exercise_draft.py` (14)** — asks Gemini free tier (`free_cloud`, never paid) to draft a how-to; ONLY the exercise name is sent. Python enforces: saved under the name Joey typed (the model's spelling becomes an alias), ≥3 steps, ≥1 primary muscle, "not an exercise" is refused. Real run read: drafts good; "Windmill arms" = big slow arm circles, arms moving in opposite directions (his meaning; prompt says so).
**2b-ii chat commands (`test_atlas_chat_library` 18)** — `show exercise <name>`, `draft exercise <name>`, `reviewed <name>` (only a command when the name is really in the library, so "reviewed the plan" is normal chat), `exercise library` (first 50 listed).

**3a-i `training_profile.py` (29)** — locked `data/training_profile.json`, Joey's own words (cleaned to one line, length-limited, nothing a model says is written in). Fields: goal (+ derived goal_type: strength/muscle/fat_loss/endurance/general from the EARLIEST goal word, changeable), experience, consistency, days_per_week (1–7), session_minutes (15–180), equipment, limitations (list, ≤20), activity, preferences, program_style (ppl/upper_lower/full_body/bro_split/auto), body, notes, setup_complete, next_day {day,set_at} (manual override), timestamps. Two approval actions: save whole profile, change one thing.
**3a-ii `atlas_setup.py` (26)** — Python-led interview, NO model, 12 fixed questions one per message: goal; experience; consistency (last 3 months); days per week; minutes per session; equipment; injuries/limitations (type "none"); other activity (swimming…); likes/avoid; program style; optional body numbers; anything else. Controls: `skip`, `back`, `cancel setup`, `continue setup`, `atlas setup`/`redo setup`. At the end the whole profile is a PROPOSAL (approve to save). State file `data/atlas_setup_state.json`; an interview untouched for 12 h stops capturing messages. Profile commands (all proposals): `show profile`, `set goal …`, `set goal type strength|muscle|fat loss|endurance|general`, `set days 4`, `set minutes 60`, `set program ppl`, `set equipment|experience|consistency|activity|preferences|notes|body …`, `add limitation …`, `clear limitations`.
**3b `programs.py` (20) + `atlas_program.py` (27 with 3c)**
- Templates: **ppl** Push (chest, shoulders, triceps) / Pull (back, biceps, rear delts, forearms) / Legs (quads, hamstrings, glutes, calves); **upper_lower**; **full_body** A/B; **bro_split** Chest/Back/Shoulders/Arms/Legs. EVERY day carries a core (abs) finisher, dropped only under 40-minute sessions.
- "You decide": 1–3 days → full body, 4 → upper/lower, 5+ → ppl, no days set → full body.
- Session sizing by minutes: <25 → 2 main, 25–37 → 3, 38–52 → 4, 53–75 → 5, ≥76 → 6; warmup 3 (≤45 min) else 4; cooldown 2 (≤45) else 3.
- Goal table (sets / reps / rest / RPE main–accessory): strength 4 / 3–6 / 180 s / 8–7; muscle 3–4 / 8–12 / 90 s / 8–7; fat_loss & endurance 2–3 / 12–20 / 45–60 s / 7–6; general 3 / 8–12 / 75 s / 7–7; warmup RPE 5.
- Rotation: advances one day per TAGGED workout regardless of calendar days; untagged or other-style workouts never move it; changing style restarts at day 1; the latest tagged workout is by (date, logged_at); `set next day <label>` is an approved override that lasts until the next tagged workout.
- Commands: `my program` / `show program`, `set next day Pull`, `next weight <exercise>` (also "next weight for …").
**3c `progression.py` (21)** — pure Python weights. Last 2 sessions of that exact exercise (names matched like the library, aliases allowed). SUCCESS = every prescribed set hit the prescribed reps (or seconds) and RPE ≤ target (missing RPE allowed, with a note); STRUGGLE = reps missed / sets skipped / RPE ≥ target+2; else NEUTRAL. Success → +5 lbs (big lift) or +2.5 (small lift), rounded to equipment (dumbbells ≥20 lbs in 5s, everything else 2.5s), an easy session gets the same normal step; neutral or one struggle → repeat; two struggles in a row → ~10% lighter (rounded down); no history → NO weight, only "pick a weight that feels like RPE 6"; bodyweight → no weight; weights over 5,000 lbs are flagged as typos. Small lift = name words (curl, raise, extension, pushdown, kickback, calf, crunch, face pull, wrist, fly, shrug, plank) or library muscles all small; anything with press/overhead/military in the name is BIG (even shoulder presses).

## 3. Chat command precedence (agents/atlas/chat.py, stream_atlas)
1 approve/deny/pending → 2 pasted workout block → 3 library commands → 4 program commands (my program, set next day, next weight) → 5 setup interview + profile commands → 6 refusal gate → history shortcut → normal chat. All commands match only when the WHOLE message is the command (word-boundary rule, Lesson #6).

## 4. Data files and environment variables (all under `data/`, gitignored unless noted)
`fitness.json` (FITNESS_DATA_PATH), `exercise_library.json` (EXERCISE_LIBRARY_PATH), `training_profile.json` (TRAINING_PROFILE_PATH), `atlas_setup_state.json` (ATLAS_SETUP_STATE_PATH), pending approvals (PENDING_ACTIONS_PATH). Tests always point these at TEMP files.

## 5. Real bugs found and fixed this session (lessons)
- Control-character cleaner deleted characters AFTER collapsing spaces (double spaces); first fix wrongly deleted tabs/newlines → now `_squash` (whitespace → one space, other control chars dropped). Fixed in training_profile AND exercise_library.
- Unlocked read of the setup state file let 16 of 20 concurrent messages leak to the normal chat model → readers now take the writers' lock.
- A 5,000-digit number became infinity and crashed int conversion (workout_block); absurd weights (1e308) produced nonsense in progression → MAX_PLAUSIBLE_LBS; unhashable values from a damaged file crashed program lookups → `_has()` guard.
- Coach instructions repeated the fence marker lines (count 2) → reworded; model slips (extra questions, invented "40% rule", scolding about a missing warmup, "no flags means you aren't pushing") → Python cleaner + removed the "none logged" lines and the word FLAGS.
- Stale static checks fixed: test_atlas.py banned `.lower()` in chat.py and any approve call; test_atlas_logging banned the text "json.dump" (matched json.dumps).
- One unexplained flake: `test_atlas_chat_workout` "L4 20 workouts pasted at once" failed once in a full run, never reproduced in 10 more runs (the test now prints why if it recurs; treat a repeat as a real bug).
- A stray junk file with a garbled name (contained a git diff-stat) was pushed once to the PUBLIC repo; removed; a scan of all tracked files found no API keys. Always check `git status` for `.env` or strange files before `git add -A`.

## 6. Decisions log (design)
- Template/phone page: layout per exercise = muscle-group header, then name, setsxreps, weight, rest, target RPE, tips; one row per set (reps + weight, or seconds); "Your RPE" and notes below. Android phone, ONE fixed HTML page kept on the phone (offline, autosaves on the phone, kg/lbs toggle, date defaults to today); the plan is PASTED into it; the filled block is copied back and pasted into ATLAS chat. Tracker import later (Phase 5). The page does nothing smart; ATLAS decides the workout.
- "ATLAS learns" = history + Python-computed trends in context, not model training.
- Intake is Python-led (reasons: coverage, his words stay his words, privacy/cost). OPTIONAL later: one short model follow-up question after key answers (goal, injuries, experience), answers still saved in his words. Not requested yet.
- Privacy: health/limitations text is only sent to Gemini inside plan requests (he accepted); the profile file stays local.
- Default ATLAS tier: free_cloud. Paid cloud is optional.

## 7. NEXT BUILD — 3d the plan builder (design AGREED by Joey)
Agreed: `next workout` command (after an approved log ATLAS only says what is next and WAITS); plan length by `session_shape`; model picks exercises/structure only, Python sets every number; plan uses ATLAS's current tier; **variety: keep main lifts steady, rotate accessories (~60% stay the same) unless he says otherwise**; **warmups offered only from ones he has done without a discomfort note + a standard starter set (windmill arms, shoulder rolls, bodyweight squats)**; show a short readable summary THEN the paste-able plan block with each exercise's how-to embedded (works offline); exercises not in the library are listed ("Not in your library yet: X, Y. Type `draft exercise X`") and the rest of the plan still works; open injuries/limitations make the model avoid stressing exercises + a printed note (partly a model instruction; Python enforces only where the library knows the muscles).
Proposed (not yet agreed, confirm): a new module (plan_builder.py) that gathers facts in Python — profile, `rotation_state` day, `session_shape`, `goal_params`, `suggest_weight` per exercise, open injuries, allowed warmups — asks the model for a JSON plan (exercise NAMES + short tips only), validates it, attaches sets/reps/rest/target RPE/weights from Python, adds the core finisher and cooldown, embeds library how-tos; plan block format "FORGE WORKOUT PLAN v1" with Title/Date/Unit/Program:/Day: lines and the same `Exercise:`/`Prescribed:` lines as the log block so the phone page can echo them; deterministic fallback from the last session of that day if the model fails; reply cleaned in Python like the coaching reply; real-model L3 read on local + Gemini free.
After 3d: **phone page** (single HTML file), **history analysis** (increment 5: ATLAS adapts from history; trends in Python).

## 8. Research findings (web, Oct 2026; sources disagree on some numbers; nothing was cloned/run)
- No ready-made set of agents like his exists; useful pieces only.
- CIPHER: Aider (terminal pair programmer, git-tracked), OpenCode (MIT, most-starred), OpenHands (MIT core), Goose; idea: CIPHER DRIVES one of them as a tool under the approval gate. Tools churn fast (Gemini CLI retired June 2026, Roo Code archived May, Void archived June).
- ATLAS: pt-agent (Oura recovery), Fitness Assistant (RAG over ~1,200 NSCA/ACSM guideline docs: idea for guideline-backed advice), awesome-llm-apps health planner (Agno).
- DRIVE: carvector-mcp (specs, recalls, OBD-II trouble-code lookup; data service needs a key), Mater (LangGraph + Ollama + OBD telemetry), CarSoul-AI, COBALTGPT (single-car agent); live OBD needs an adapter on his 2016 Civic (optional).
- ASSET: Actual Budget (MIT, local-first), "money" CLI, Alderfi (rules first, local model for ambiguous 15–25%), FinA (keyword-routed 5 agents). Borrow categorisation/anomaly patterns, not a replacement.
- CASE: PAKTON, Lex, doc.haus; all contract-review for law firms, none covers Indiana law; borrow citation + human-review patterns.
- FLAME/STOCK: pantry.ai (Open Food Facts barcodes, expiry-first; NO LICENSE = ideas only), a Pantry app with a halal filter and recipe scoring by pantry match, PantryFin (base-unit inventory math: best idea for STOCK).
- PULSE: Eir (autonomous Windows repair: too autonomous, PULSE must propose and he approves), hematite-cli (Windows fix recipes), PC Manager (80+ tools with LOW→CRITICAL danger levels).
- HEAL (health): HealthBot (ICML 2026, local longitudinal health, report interpretation, trends, visit prep, meds), OpenHealth (local-first, Ollama), MedOS (emergency detection), BalanceCycle, DocAgent.
- Frameworks: OpenClaw (MIT, ~390k stars, 9 CVEs disclosed March 2026, ClawHub skill supply-chain risk) and Hermes Agent (MIT, Nous Research, self-improving skills; NOT the same as the "Hermes" model from Session 1). Do not replace FORGE's core with them (they conflict with the approval rule and would discard the tested guardrails).
- Licenses confirmed via GitHub API (then rate-limited): Actual Budget MIT, Hermes Agent MIT, OpenClaw MIT, pantry.ai none.

## 9. FINAL ROADMAP (his order)
- **Phase A — finish ATLAS:** 3d plan builder + `next workout` → phone page → history analysis. (Optional here: ATLAS memory (c), same pattern as DRIVE; photo scan stays deferred until image upload exists.)
- **Phase B — revisit the finished agents** (CIPHER, NEXUS, ASSET, DRIVE, ATLAS leftovers) and add what was promised in Session 1 plus the research ideas: task scheduler/crontab; helper sub-agents (light version); skill/plugin system incl. **Hermes-style self-improving skills done as approval PROPOSALS** (text-only skills first, capped, reviewed; code changes go through CIPHER + approval + tests); borrowed pieces (CIPHER driving Aider/OpenCode; ASSET categorisation layers; DRIVE OBD trouble codes; ATLAS guideline RAG); Instagram reel extractor (NEXUS) still scoped.
- **Phase C — finish the remaining agents** with all of that built in from the start: STOCK (own pantry file, direct saves with a "Logged:" line, base-unit math, Open Food Facts), FLAME (halal only, checks STOCK), CASE, PULSE, then **HEAL**.
- **Phase D — the legion** (section 11). Then dashboard + companion apps (Training tracker fixes, DRIVE Tracker channel-name mismatch + locking), voice, mobile app, Autonomous Build System.

## 10. HEAL — the 10th agent (decided)
H.E.A.L. = Health Records, Evaluation, Appointments and Labs. Voice = **Dr. House** (very aggressive, sardonic, "everybody lies", wants the data). LOCAL-ONLY like ASSET (no model_tier, never cloud). Python-enforced safety rails, never the character's call: urgent symptoms get a serious, clear "get care now" with the act DROPPED; never mocks a possibly serious symptom; never discourages seeing a doctor; no diagnosing; no dosing. It is a health organizer + visit coach (records, medications, appointments, trends, plain-words explanations, questions for the doctor, when-to-see-a-doctor guidance). Inputs: typed notes first, lab PDFs later (needs file upload + a local document parser). Sharing with ATLAS: HEAL publishes only a short, user-approved "training notes" list (for example "avoid heavy overhead pressing until cleared") that ATLAS may read; ATLAS never sees raw medical data; HEAL may read ATLAS limitations.

## 11. The NEXUS legion (decided direction; built LAST)
- NEXUS leads a swarm: hundreds of short-lived ROLE-BASED WORKERS (researcher, designer, builder, tester, reviewer, integrator) flowing through a TASK GRAPH (dependent and independent tasks), a limited number running at once (start 5–10, measure, scale). NOT hundreds of permanent personalities.
- Briefing loop (valuable even before the legion): NEXUS sends a numbered question list; he answers; NEXUS asks another list while anything is unclear (Python keeps a checklist: goal, deliverables, constraints, acceptance tests, environment, budget/time, risks, out-of-scope; unanswered items become flagged assumptions he approves) until a written agenda he approves; then plan (validated DAG, exclusive file owners, a pass/fail check per task), workers, verification (real test runs, not a worker's claim), guardrails (limits, kill switch, logs).
- **It must be FREE:** only local Ollama models on his RTX 5070 Ti 16GB + the free Gemini tier; budgets are time, GPU hours, request counts and retries, not dollars; a paid-escalation switch exists but stays OFF. Expect it to be slow (queue, overnight runs) and weaker than paid models at complex multi-file work. Gemini free limits are per PROJECT (extra keys do not help), have been cut before, and free-tier content may be used to improve Google's products, so private data stays local. 16GB cards: gpt-oss:20b (~14GB) or qwen3 14B are the commonly recommended coders; 30B coders need 24GB and slow badly when they spill into system RAM (measure on his machine first). Model router: local first, Gemini free for planning/hard steps, automatic backoff and fallback to local on "too many requests".
- Approval is at the RUN level: he approves the agenda, plan and limits; workers act only in a separate sandbox folder (he is OK installing Docker/WSL for isolation); anything touching real FORGE code or his system arrives as ONE reviewable change.
- First real test: something complex like a slice of FORGE itself (for example rebuild one agent from a written spec) before pointing it at anything bigger.
- Evidence behind the cautions: multi-agent systems use far more tokens, only pay off on wide parallel work, and fail through bad specs, misunderstandings and weak verification (Berkeley study of 1,600+ traces); parallel agents editing the same files overwrite each other. Related projects: Claude-Flow, Kimi Agent Swarm, OpenClaw sub-agents, Composio Agent Orchestrator, Spec Kit, the Loop Engineering Kit's "grill" interview, BMAD Method.

## 12. Open items / not yet decided
- 3d format details marked "proposed" in section 7; the exact plan block layout the phone page will parse.
- Phone page build (single HTML file) and how it gets onto his Android phone (he is fine with a file on the phone; pasting plans in).
- Whether to add ATLAS memory (c) in Phase A.
- ATLAS injury-severity default "mild" when unstated (revisit); optional model follow-up questions in setup.
- ATLAS photo scan + macro estimates from food photos (BACKLOG), later FLAME builds a halal diet from them.
- STOCK/FLAME/CASE/PULSE/HEAL specifics (each needs its own decisions before code).
- Instagram reel extractor "how it is saved" detail; scheduler/sub-agents/skills designs.
- DRIVE's prompt still hardcodes the 2016 Civic; DRIVE local replies invent colourful Clarkson flourishes (sanity-check car claims).
- Phase 5 tracker fixes: preload/main channel mismatch, locking before switch-over, chat edit/delete of a wrong log entry.

## 13. Regression baseline (commit 2d856e4) and commands
ATLAS (`agents\atlas`): atlas 15, actions 26, chat_library 18, chat_workout 32, extract 31, l4_l5 15, logging 26, program 27, setup 26, tools 14, units 34, exercise_draft 14, exercise_library 30, programs 20, progression 21, training_profile 29, workout_block 33, workout_coach 24, workout_log 30.
Shared (`shared`): action_gate 24, asset_memory 12, asset_memory_l4_l5 8, drive_memory 30, model_client 22, model_client_l4_l5 8, model_json 11, nhtsa 26, normalizers 14, phase0 35, phase0_l4_l5 9. CIPHER / NEXUS / ASSET / DRIVE counts: see Session 14's baseline above (unchanged).
Real-model (L3) files that were read this session: `agents.atlas.test_workout_coach_l3` (44 mechanical, read), `test_exercise_draft_l3` (38, read), `test_atlas_chat_library_l3` (12, read).

    cd "D:\Projects\Forge"
    Get-ChildItem agents\atlas\test_*.py | Where-Object { $_.BaseName -notlike "*_l3" } | ForEach-Object { "== " + $_.BaseName; python -m ("agents.atlas." + $_.BaseName) 2>&1 | Select-String -Pattern "passed|FAIL" }
    Get-ChildItem shared\test_*.py | Where-Object { $_.BaseName -notlike "*_l3" } | ForEach-Object { "== " + $_.BaseName; python -m ("shared." + $_.BaseName) 2>&1 | Select-String -Pattern "passed|FAIL" }

After every green increment: `git status` (look for .env or odd files), `git add -A`, `git commit -m "..."`, `git push`.

## 14. How the next chat should start
1. Read this record + the three project files. Ask Joey (one numbered list) for his hands-on impressions of setup / my program / next weight / draft exercise, and confirm the "proposed" 3d points.
2. Clone the repo into the sandbox, install the packages in section 1, confirm the baseline passes there.
3. Build 3d in the sandbox in small increments (facts gatherer → model call with Python validation → plan block renderer → `next workout` command → real-model read), hand him verified FIND/REPLACE blocks + exact PowerShell steps, and wait for his green run before moving on.

# FORGE — Completion Record, Session 16
*(terminal chat script, power goal, shoulder rule, RPE-led progression, struggle notes read by the local model, logging note, goal order, 3d plan-builder decisions. Last commit pushed: fa694f3 on main. Paste this into the Completion Record file.)*

## 0. Where things stand
- **ATLAS** now has everything from Session 15 plus: a terminal chat to use it (`chat_atlas.py`), a `power` goal type, a shoulder/biceps limitation rule, an RPE-led progression rule, struggle notes read by the local model, a "cannot log or approve" note in normal chat, and a stored goal order with goal start dates.
- Everything below is CLOSED at L1-L5 on Joey's real machine. Whole non-L3 suite on his machine at commit 137d1a2: 0 suites not fully green. fa694f3 only changed chat_atlas.py.
- **NEXT BUILD: 3d, the plan builder + `next workout`.** All design questions are answered (section 7). First small piece: the facts-gatherer.
- Joey has now tried in the real chat: `atlas setup`, `my program`, `set next day`, `next weight`, `draft exercise`, pasting a workout. All behaved correctly.
- His real profile is saved in `data/training_profile.json` (goal type power, 60 min, shoulder limitation, goal order set).

## 1. Standing rules (new or reconfirmed)
- Claude never creates files in his folder. Code arrives as FIND / REPLACE blocks or whole new files; he wants exact copy-paste steps (PowerShell, from `D:\Projects\Forge`). Questions come in ONE numbered list.
- **Walkthroughs must be very explicit** (he once pasted a log line by line because the "type paste first" step was easy to miss).
- Claude tests new code in its own private sandbox copy first (clone of GitHub; mocked tests only), so he must commit/push after every green increment. The sandbox has no Ollama: real-model checks (L3) run on his machine and he pastes the output for Claude to READ.
- **NEW design preference: he does NOT want keyword lists to understand what he writes ("I want ATLAS to be an AI agent, not a chatbot").** A model reads his words; Python only guards the model's output and does all numbers and rules.
- Bug rule unchanged: found bugs are fixed immediately, even in closed features.
- **Use `python chat_atlas.py --test` for experiments and plain `python chat_atlas.py` for real use.** No `$env:` lines needed. The banner says REAL DATA / TEST MODE / WARNING.
- Whole-suite command (accepts both output styles; older CIPHER/NEXUS/ASSET/shared suites print "N passed, 0 failed, N total", newer ones "N/N passed"):

      $bad = 0
      Get-ChildItem -Recurse -Filter "test_*.py" agents,shared | Where-Object { $_.BaseName -notlike "*_l3" } | ForEach-Object {
        $mod = ($_.FullName.Substring((Get-Location).Path.Length+1) -replace '\\','.' -replace '\.py$','')
        $line = python -m $mod 2>&1 | Select-String -Pattern " passed" | Select-Object -Last 1
        if (-not $line -or $line.Line -notmatch '^(\d+)/\1 passed|^(\d+) passed, 0 failed, \2 total') { "NOT GREEN: $mod  $($line.Line)"; $bad++ }
      }
      "suites not fully green: $bad"

- After every green increment: `git status` (look for `.env` or odd files), `git add -A`, `git commit -m "..."`, `git push`.

## 2. What was built (all under `agents/atlas/` unless noted; counts from his real runs)

**Terminal chat (`chat_atlas.py`, repo root, commits 2c0b3c9, 6cb144b, fa694f3)**
- FORGE has no dashboard yet, so this is the way to talk to ATLAS. Paste a workout log directly (first line `FORGE WORKOUT LOG`), then type `END`; typing `paste` first also works. A lone log fragment is refused with a hint instead of being sent to ATLAS.
- `--test` mode points all five data files at throwaway files inside the one run. The banner shows which profile and fitness files are in use, and warns if a leftover `TRAINING_PROFILE_PATH` is redirecting it.

**Power goal type + shoulder/biceps rule + wording (commit 6f13f58; `test_atlas_limits_power` 15)**
- `power` goal type: 3-5 sets, 3-5 reps, rest 120-180 s, RPE 7 main / 6 accessory. Words power / explosive / plyometric find it; "powerlifting" stays strength. `set goal type power` works.
- While one of his limitation notes mentions biceps / shoulder / labrum / rotator (whole words, `programs.limit_flags`): biceps is dropped from every day in `my program` (`focus_for`), warmups skip windmill arms / arm circles / shoulder circles / shoulder rolls, and a "check with your physical therapist before overhead or heavy pulling moves" line is shown. The warmup and PT parts are functions and constants waiting for the plan builder to use them. `programs.py` now imports `shared.keyword_gate` (its static test whitelist was updated).
- Progression wording fixed: "2 of 3 sets hit the prescribed 8 reps" replaced the confusing "reps missed".

**RPE-led progression + struggle notes (commit e84f0cf; `test_progression_rpe` 13, `test_note_reader` 16, `test_note_reader_l3` 49 real-model checks)**
- Per exercise, only the sets he DID are judged; the RPE he reports is the main signal:
  - RPE 2+ over target: struggle.
  - RPE 1 over: reps hit -> neutral (repeat the weight); reps missed -> struggle.
  - RPE equal to target: reps hit -> success; reps missed -> struggle.
  - RPE below target: reps hit -> success; reps missed -> neutral.
  - No RPE: reps hit -> success (with a note); reps missed -> neutral.
- A skipped set never gives an increase (at best repeat) and is never a struggle by itself. No sets done = unknown, never success.
- His own struggle word beats the table. `note_reader.py`: when a workout is pasted, the LOCAL model (never the cloud) reads the Notes line under each MAIN exercise and says struggled / fine / unclear. Python guards: the model sees only the note text (no weights or RPE), anything odd becomes "unclear" and is never counted, every reading is shown in the proposal ("Struggle noted: Bench press (your note: ...)"), nothing saves until he approves, and a down model gives one visible line and sets no flags. Saved as `struggled: True` on that exercise; the proposal-only `note_readings` is never saved; the duplicate fingerprint is unchanged.
- Two struggles in a row still deload about 10%.
- Real model read (49/49): obvious notes all right ("no struggle", "didn't struggle at all", "wasn't too heavy" correctly "fine"). Ambiguous ones wobble between a single call and a batch ("hard but I finished all my reps", "could have done more"). That is safe because he sees each reading and approves.
- His real-chat note test matched expectations: Bench press flagged, "no struggle, felt smooth" not flagged, "skipped the last set, didn't feel like it" not flagged and the weight repeated at 100 lbs.

**"Cannot log" note in normal chat (commit 6cb144b; `test_atlas_logging_note` 7)**
- `LOGGING_NOTE` in `chat.py`: the model is told it cannot save, log, approve or change anything, and must not claim it did.

**Goal order (commit 137d1a2; `test_goal_order` 19)**
- `set goal order power, strength, muscle, endurance, fat loss` is a proposal. Separators: commas, then, and, >, arrows, semicolons. Unknown goals and repeats are refused.
- The first goal in the order IS the goal type, and training numbers follow it. With an order set, `set goal type X` moves X to the front (inserting it if missing), and `set goal ...` text no longer changes the goal type.
- `goal_history` records when each goal started and ended (cap 50). `show profile` shows "Goal order: ..." and "Current goal (power) since <date>".
- Redoing `atlas setup` keeps his order and history. His real order: power > strength > build muscle > endurance > fat loss (set 2026-10-18).

## 3. Real bugs found and fixed (lessons)
- **ATLAS normal chat claimed "APPROVE. It's logged. It's in the damn system" when nothing was logged** (found when log lines were sent one by one). Fixed with `LOGGING_NOTE` (DRIVE already had the same kind of note; ATLAS did not).
- A control character (`\x00`) in a note would have reached the model: stripped in `note_reader._one_line`.
- Old tests that encoded the old rule were updated (a skipped set is now neutral, not a struggle). `test_programs` whitelists the new pure helper import.
- His real profile looked blank once: leftover temp-file environment variables from an earlier terminal made the chat silently use a throwaway file. His real file was untouched. Fix: banner + `--test` mode (see section 1).
- My whole-suite command wrongly flagged 20 older suites because they print a different summary format; the command now accepts both. All 20 had 0 failures.
- Setup quirks seen in his run: a range answer ("30 to 120 minutes") saves the FIRST number (30); "it varies, sometimes 3 days, sometimes none" saved 3. He corrected minutes with `set minutes 60`. No code change.

## 4. Decisions log
- Cursing in ATLAS (Goggins voice) is KEPT.
- `next workout <minutes>` overrides the saved 60 for one workout.
- **No explosive exercises by default** (see the exclusion list in section 7); explosive work only if he asks and his PT agrees. Claude is not a doctor or PT; the physical therapist decides what is safe for the labrum tear. He has not yet been told by his PT or doctor which movements are OK or off-limits.
- **Goal-phase proposals (build LATER, in the history-analysis increment):** ATLAS proposes moving to the next goal only when it judges him ready, like a professional trainer, always as an approval proposal and pure Python. DRAFT criteria (numbers not yet confirmed): at least 4 weeks AND 12 logged sessions in the current goal; most tracked main lifts went up at least once in his last 6 sessions; no run of struggles; no discomfort notes in his last 3 sessions; if clearly stalled, propose a lighter week or different exercises, not a goal switch.
- Intake stays Python-led; the model is used to READ his free-text notes (section 2), with Python guarding the output.

## 5. Chat command precedence (agents/atlas/chat.py, stream_atlas)
1 approve/deny/pending -> 2 pasted workout block (now with the note reader) -> 3 library commands -> 4 program commands (my program, set next day, next weight) -> 5 setup interview + profile commands (now incl. `set goal order`, matched BEFORE the generic `set goal ...`) -> 6 refusal gate -> history shortcut -> normal chat (with LOGGING_NOTE). All commands match only when the WHOLE message is the command.

## 6. Regression baseline (commit 137d1a2 code, fa694f3 head)
ATLAS (`agents\atlas`): atlas 15, actions 26, chat_library 18, chat_workout 32, extract 31, l4_l5 15, logging 26, program 27, setup 26, tools 14, units 34, exercise_draft 14, exercise_library 30, programs 20, progression 21, training_profile 29, workout_block 33, workout_coach 24, workout_log 30, **limits_power 15, progression_rpe 13, note_reader 16, atlas_logging_note 7, goal_order 19**.
Shared, CIPHER, NEXUS, ASSET, DRIVE: unchanged from Session 14 (all green in his whole-suite run).
Real-model (L3) files read this session: `agents.atlas.test_note_reader_l3` (49/49, output read).

## 7. NEXT BUILD, 3d the plan builder: design AGREED (all his answers)
- `next workout` (and `next workout 90` for a minutes override). After an approved log ATLAS only says what is next and WAITS. Nothing is saved until he pastes the filled-in log back.
- **Flow:** Python gathers facts (profile and goal order, rotation day, `session_shape`, `goal_params`, `suggest_weight` per exercise, open injuries, limits flags, allowed warmups, his exercise library) -> the model picks exercise NAMES and short tips only (JSON) -> Python validates, sets EVERY number, removes disallowed exercises, adds the core finisher, warmup and cooldown from the lists below, embeds library how-tos -> reply = short readable summary, then a paste-able plan block "FORGE WORKOUT PLAN v1" (Title / Date / Unit / Program: / Day: lines and the same `Exercise:` / `Prescribed:` lines as the log block, so the phone page can echo them). Exercises not in the library are listed ("Not in your library yet: X, Y. Type `draft exercise X`") and the rest of the plan still works. If the model fails: deterministic fallback from his last session of that day. The reply is cleaned in Python like the coaching reply (invented numbers dropped, no "saved/logged" claims).
- **Variety:** keep main lifts steady, rotate accessories (about 60% stay the same) unless he says otherwise.
- **`draft missing`** (YES): drafts how-tos for every exercise of the latest plan that is not in the library, one proposal each.
- **Warmups (approved list, nothing that loads the shoulder):** 3-5 min easy bike or walking, bodyweight squats, glute bridges, hip circles, leg swings, cat-cow. Warmups he has done without a discomfort note may be added later.
- **Cooldown (approved):** hamstring stretch, quad stretch, hip flexor stretch, calf stretch, child's pose.
- **Core finisher (approved, model picks only from this list):** plank, side plank, dead bug, bird dog, glute-bridge march, crunches.
- **Exclusions and notes (enforced in Python):** never include names with "curl" or chin-ups; rows, pulldowns, pull-ups, overhead/military moves and shoulder presses are allowed WITH a "check with your PT" line next to them; no explosive moves by default (jumps, cleans, snatches, throws, slams, burpees, kettlebell swings).
- **Privacy:** the plan request, including his shoulder limitation sentence, goes to the Gemini free tier (ATLAS's current tier is free_cloud). He is OK with it. Paid cloud stays optional.
- **First plans:** he has no logged history, so most exercises will not be in the library and no weights will be suggested, only "pick a weight that feels like RPE 6".
- **Increments:** (1) facts-gatherer, (2) model call + Python validation, (3) plan block renderer, (4) `next workout` + `draft missing` commands, (5) real-model read on local and Gemini free. After 3d: phone page (single HTML file), then history analysis (trends in Python, goal-phase proposals).

## 8. Roadmap (unchanged from Session 15) and open items
- Phase A: finish ATLAS = 3d -> phone page -> history analysis (ATLAS memory (c) optional, photo scan deferred). Phase B: revisit finished agents (scheduler, light sub-agents, skills/plugin system with approval-gated self-improving skills, borrowed pieces, Instagram reel extractor). Phase C: STOCK, FLAME (halal only), CASE, PULSE, HEAL (Dr. House, local-only). Phase D: the NEXUS legion (free, local Ollama + Gemini free tier), dashboard and companion apps, voice, mobile, Autonomous Build System.
- Open: confirm the draft goal-phase numbers when history analysis is built; whether to add ATLAS memory (c) in Phase A; ATLAS injury severity default "mild"; optional model follow-up questions in setup; photo scan and macros backlog; STOCK/FLAME/CASE/PULSE/HEAL specifics; reel extractor save format; DRIVE prompt still hardcodes the 2016 Civic and its local replies invent Clarkson flourishes; Phase 5 tracker fixes (preload/main channel mismatch, locking before switch-over, chat edit/delete of a wrong log entry).
- Setup parsing could be smarter about ranges and "it varies" answers (it takes the first number). Not requested yet.

## 9. How the next chat should start
1. Read this record and the three project files. Clone the repo into the sandbox (`git clone`, install packages from the Session 15 record plus `chromadb`), confirm the baseline passes there (commit fa694f3).
2. Build 3d increment 1 (the facts-gatherer, pure Python, no model) in the sandbox with tests; hand him FIND/REPLACE blocks or new files with exact PowerShell steps, and wait for his green run before moving on.
3. Keep every walkthrough step explicit, and remind him to commit and push after each green increment.

# FORGE — Completion Record, Session 17
*(ATLAS plan builder 3d-1 and 3d-2, ease-in, doctor's rules, the rules system 1.1 and 1.2 with four real-model rounds. Last commit pushed: 3685b1d on main. Paste this into the Completion Record file.)*

## 0. Where things stand
- ATLAS can now build a validated workout plan (`python -m agents.atlas.plan_builder`), takes its safety rules from a rules file you control, and lets you create rules by talking to ATLAS.
- DONE and pushed: 3d-1 (facts), 3d-2 (plan builder), ease-in, wider Full body A labels, rules store (1.1), rule writer (1.2, closed after 4 real-model rounds).
- BUILT ONLY IN CLAUDE'S SANDBOX, NOT ON JOEY'S MACHINE: item 1.3a (see section 5).
- NOT YET BUILT: `next workout` command, plan summary and "FORGE WORKOUT PLAN v1" block, `draft missing` (items 1.4); ladder moves after workouts and normal-chat guard (1.3b); phone page (Phase 2); history analysis (Phase 3).
- Joey has NOT pasted a whole-suite regression since commit fcdda2d (agreed: once at the end of each phase; the end of Phase 1 is when it is due).

## 1. Build plan tracker (shown in every reply, his request)
Phase 1 finish the plan feature (3d): 1.0 facts + builder + ease-in + exclusions DONE | 1.1 rules store DONE | 1.2 rule writer DONE | 1.3a plans use the rules BUILT, NOT DELIVERED | 1.3b ladder moves + chat guard + `my program` on rules | 1.4 plan summary + plan block + `next workout` + `draft missing` | 1.5 real-model read, whole suite, close 3d.
Phase 2 phone page (single offline HTML file; plan pasted in, filled log copied back). Phase 3 history analysis (built after about 2 weeks of his real logs). Phase 4 optional polish (ATLAS memory, smarter setup answers, injury severity default, settings by chat).

## 2. Standing rules (new or reconfirmed this session)
- Claude never edits his project files; code arrives as FIND/REPLACE blocks or whole new files, with exact PowerShell steps. Claude tests in its own sandbox clone first (mocked tests only; real-model L3 runs happen on his machine and he pastes the output).
- Every reply states where we are in the build plan.
- He wants rules he sets up WITH ATLAS, not hardcoded rules ("I really don't want hardcoded rules").
- A model never enforces a safety rule: Python does. A real model that ignores a rule gets a Python guard.
- Numbers are never repaired silently (see section 4).
- Questions come in one numbered list. Walkthroughs are explicit. Whole-suite runs once per phase.
- Replies must stay small: one step per reply, no full-file dumps unless asked, no long silent chains. (He complained about slowness and size; see section 7.)

## 3. What was built (commits are his, counts from his real runs)
- 23ad07c, fcdda2d  plan_facts.py (agents/atlas): pure-Python facts for `next workout`: day, session shape, goal numbers, approved warmups/cooldowns/core, last session of the same day, main lifts kept and about 60% of accessories kept, suggested weights from progression.py, library candidates. test_plan_facts 37/37. Leg and hamstring curls allowed.
- f5f2303, 20e800c  plan_builder.py: the model picks exercise NAMES only; Python sets every number (main lifts: top of the sets range, low reps, longest rest; accessories: the opposite), validates names, two model tries, fallback to the last session of that day or a plain error, drops tips containing numbers, promises, medical words or the injured joint. test_plan_builder 49/49. Real Gemini and local plans read and correct.
- 66300f4  Ease-in: the first 3 tagged workouts get one fewer set and effort capped at RPE 6. Full body A muscle list now quads, hamstrings, glutes, chest, back, shoulders. 40/40, 51/51.
- 8388467  Lateral raises were never planned while the shoulder limitation was on file (temporary, replaced by the rules). 41/41, 52/52.
- bc85832  1.1 training_rules.py: locked data/training_rules.json, five rule kinds (never plan names with these words; note; effort cap; ladder; leave a muscle out), whole-word matching, ladder logic (45 down to 0 in steps of 5, pain steps back, a comfortable workout at the end finishes it). 33/33.
- c88df5c, 9532fe7, a28118b, 3685b1d  1.2 rule writer (atlas_rules.py, exercise_vocab.py, three approval types in atlas_actions.py): `rules`, `add rule <words>`, `remove rule <id>`, `set angle <id> <n>`, `rules setup`. The LOCAL model drafts, Python guards, he approves every rule. Final counts: test_training_rules 38, test_atlas_rules 40, test_exercise_vocab 10, test_atlas_setup 27.
- Profile commands that were too long (over 300 characters, or with line breaks) are now answered plainly instead of falling into normal chat.

## 4. Real bugs and lessons (all found by his real runs)
- His 348-character `add limitation` fell silently into normal chat (limit 300). The earlier `clear limitations` had already gone through, leaving no limitations and the temporary shoulder protections off until he re-added three shorter lines. Lesson: test the exact line before handing it over.
- Real model, run 1: "no explosive moves" became a rule on the single word "explosive" (blocks nothing); plurals and -ing forms were not matched; a ladder with swapped start/end was refused.
- Run 2: the model invented examples containing the same word ("explosive jump") so the example self-check passed; my "repair" of the ladder step sign turned a swapped start/end into a consistent rule that started at 0, the straight-out position. Lesson: repairing safety numbers silently is wrong; refuse and state the numbers.
- Run 3: it also made a note rule on the word "exercise" from "I want to be careful".
- Final defences: a reference list of real exercise-name words (every word and example must be made of them, plus words from his own library), examples must be blocked by the drafted words, every number must be in his sentence (only a ladder END of 0 may be missing), singular/plural/-ing matching, one retry with the reason, and a model that is down or says "unclear" is never retried.
- Other fixes: tips may not mention the body part his limitation text names (words come from his own text); a malformed rule entry no longer crashes matching (it is ignored); a model reply typed `None` was once treated as "no reply" in a test fake.
- Test lesson: several assertions Claude wrote could never fail ("or True", "if False"); they were found and removed. Claude's own whole-word test caught a substring bug ("burpees" contains "rpe").

## 5. Item 1.3a (built in the sandbox only; the sandbox is not saved anywhere else)
- plan_facts and plan_builder read his rules file; EVERY hardcoded safety list was removed from them (explosive words, curl words, lateral-raise block, shoulder flags, PT note). Exclusions, notes, effort caps, muscles left out and ladders all come from his rules.
- With no active rules ATLAS refuses to plan: "you have no training rules yet ... type 'rules setup'".
- A ladder rule puts "Arm angle from the wall: 45 degrees (back to a wall, arms up at that angle from the wall)." at the start of the tip, and the plan lists its ladders.
- Effort caps from his rules apply to unknown-muscle exercises too (safe side); his RPE 5 rule is "only during the ease-in".
- Sandbox counts: test_training_rules 39, test_plan_facts 44, test_plan_builder 55, test_atlas_rules 40; sandbox regression green except the known no-Ollama quirk (shared.test_model_client_l4_l5, 2 tests need a real Ollama).
- Delivery attempt: a small patch tool (apply_patch.py: all-or-nothing, keeps Windows line endings, checksum-verified blocks) and a 46 KB patch of 52 edits across 8 files. Verified on a clean copy of his commit, on a Windows-line-ending copy, and a mismatched copy changed nothing. One leftover: the patched test_atlas_rules.py ends with one extra blank line compared with the tested file.
- `programs.limit_flags` still exists and is still used by the `my program` view (it reads the limitation text), so `my program` and the plans disagree until 1.3b.

## 6. Decisions log (Joey's, health items in his own words)
- Doctor (2026-10-19): can train, slowly and with light weight first; absolutely no explosive moves (doctor's orders); everything else is fair game except lateral shoulder raises, done as: back to a wall, arms up at an angle from the wall, starting 45 degrees, 5 degrees closer to the wall each workout, going back to the previous angle on pain; at 0 it is a normal lateral raise. Curls and chin-ups stay blocked for caution (his words: "still I'd be cautious"); the earlier belief that biceps use worsens the tear "turned out to be untrue". No "check with your PT" note.
- RPE 5 for anything upper body with arms moving, ONLY during the 3-workout ease-in. Weights and no history: "pick a weight that feels like RPE 6" (a one-word change to 5 remains his call).
- Angle moves after a workout: ATLAS proposes the next angle 5 lower; pain in the note (read by the local note reader) proposes the previous angle; a skipped exercise moves nothing; he approves. The angle is shown at the start of the exercise tip.
- Plans refuse to build while there are no rules (Claude's decision, he said he did not know).
- The local model only ever drafts SIMPLE rules; anything it refuses he retypes simply; the doctor's rules come from `rules setup`, which does not use the model.
- Units lbs for now; core finisher 2 sets, 45 s rest, RPE 6 (plank 30 s, side plank 20 s, others 10 reps); warmups 1x10 (bike 5 min); cooldown stretches 30 s. (Defaults Claude chose; he did not object.)
- Phase 3 is built after about 2 weeks of his real logs, so thresholds are calibrated on real numbers.

## 7. Process findings (why replies became slow and huge)
Every reply carries the whole project record plus a very long chat; Claude pasted full files and 50 to 70 KB answers, ran the whole regression (about 200 seconds) many times, chained many steps silently after "Continue", and 1.2 took four rounds. Item 1.3a grew into 8 files and a patch tool (scope creep). Fixes: one step per reply, short replies, run only the suites a change touches, ask before any refactor of more than one file.

## 8. His real data and rules right now
- Profile: three limitations saved (labrum tear and cautious about biceps; no explosive moves; lateral raises only with the angle progression). Goal power, 60 minutes, 3 days, full body program.
- Rules file (4 rules): no explosive moves; lateral raise ladder at 45 degrees; RPE 5 upper body during the ease-in; no curls or chin-ups except leg and hamstring curls. NOT approved: "leave biceps out of the workouts" (id bb167142, still waiting in the queue).
- Until 1.3a reaches his machine, plans still use the temporary hardcoded behaviour, which depends on the limitation text.

## 9. Open items
- Decide: pause 1.3a, finish it in small steps, or finish the patch route (offered, not yet answered).
- Biceps-left-out rule: approve or deny the pending proposal.
- First-time weight wording RPE 6 vs 5.
- 1.3b, 1.4, 1.5; Phases 2 to 4 (see section 1).
- Whole-suite regression due at the end of Phase 1.
- Not ATLAS itself: photo scan and macros, Training tracker fixes, chat edit/delete of a wrong log entry, dashboard approvals, scheduler/sub-agents/skills, voice, mobile, Autonomous Build System.

## 10. Regression baseline at commit 3685b1d (his runs)
test_exercise_vocab 10, test_atlas_rules 40, test_training_rules 38, test_atlas_setup 27, test_atlas 15, test_atlas_actions 26, test_atlas_chat_library 18, test_atlas_chat_workout 32, test_plan_facts 41, test_plan_builder 52, test_programs 20. Other ATLAS, shared, CIPHER, NEXUS, ASSET and DRIVE suites unchanged from Session 16.

## 11. How the next chat should start
1. Read this record and the project files. Clone the repo (HEAD should be 3685b1d), install the packages from the Session 15 record.
2. Ask Joey ONE question: which of the three options for 1.3a (pause, small steps, patch route). Then do exactly that, in small replies.
3. Keep every reply short, with the build tracker on top, and ask before any change touching more than one file.

# FORGE — Completion Record, Session 18
*(Financial Tracker: audit, Step A data safety, offline, Step B1 dates/bills/forecast, B2 design agreed. Last commit pushed: 0364079 on main. Paste this into the Completion Record file.)*

## 0. Where things stand
- This session was a side trip from ATLAS: Joey asked to test and improve his existing Financial Tracker (Electron app, "Vault"). ATLAS is unchanged since Session 17 (item 1.3a still undecided: pause / small steps / patch route; 1.3b, 1.4, 1.5 and Phases 2-4 not started).
- The NEW tracker lives in `apps/financial-tracker/` (copied from `reference/Financial Tracker/FinancialTracker/Files`; `reference/` stays an untouched copy of the old one).
- The OLD tracker stays Joey's LIVE app until the switch-over (B6): `D:\Projects\Financial Tracker\FinancialTracker\financial-tracker-data.json`. ASSET still reads that file (its built-in default path). The new app only ever runs on throwaway COPIES until then.
- Step A (data safety + offline) is DONE and hands-on tested. Step B1 (dates, bills, forecast hours, paycheck dates) is DONE. B2 design is AGREED (section 6); no B2 code yet.

## 1. Standing rules (new or reconfirmed this session)
- Joey is running low on tokens: ONE small step per reply, short replies, no big chunks; wait for his green run before the next step. Every reply says where we are in the plan.
- Claude never edits his files; every change is a FIND / REPLACE block (Ctrl+H, "1 of 1" match) or a whole new file, with exact PowerShell steps. Claude tests in its own sandbox clone first (mocked tests only); Joey runs the real checks and pastes the output. Claude must not run commands that stop his other programs (it once ran Stop-Process -Name electron, which closed his normal tracker; nothing was lost; never again).
- After every green step: git status, git add -A, git commit, git push. Do not commit on a failing test (it happened once; fixed in the next commit).
- Tests must be able to FAIL: Claude mutation-checks new tests by deliberately breaking the code and confirming the tests notice.
- Throwaway copy for hands-on checks: `D:\Projects\Forge\data\ft-handson\copy.json` (data\ is gitignored). Launch: `cd "D:\Projects\Forge\apps\financial-tracker"` then `npx electron . --data-file "D:\Projects\Forge\data\ft-handson\copy.json"`.
- Whole test command: `cd "D:\Projects\Forge\apps\financial-tracker"` then `npm test` (runs 7 suites in order).

## 2. Repo and config facts
- FORGE's real settings file is `D:\Projects\Forge\shared\.env` (NOT the repo root). It has NO `FINANCIAL_DATA_PATH` line yet; do not add it until switch-over (two apps writing one file is the thing to avoid).
- Data path priority in the new app: `--data-file` launch option > `FINANCIAL_DATA_PATH` in shared\.env (or a root .env) > Windows system variable > `Documents\FinancialTracker\financial-tracker-data.json`. The .env wins over a stale system variable (Lesson #12). If the file is missing the app SAYS SO and creates nothing.
- Sandbox recipe for the tracker: clone the repo, `git reset --hard && git clean -fdq apps && git pull` before each step (the sandbox only sees what Joey pushed); jsdom installed outside the repo and symlinked as node_modules; Linux honours TZ so the time-zone tests really run there.
- Commits this session (all on main): 96b203d (Financial Tracker added to reference/), 26ec643, cf53436, af7150e, db48fdc, 7d48e64, 9f7f2e9, 86e84c9, 233359f, 0f08a7e, 42e89e7, b905ad2, 5545f98, 0364079.

## 3. What was built (files in apps/financial-tracker/)
- `datastore.js` (+ `datastore.test.js`, 58): loadData (ok / missing / corrupt / invalid / error, never throws, never creates a file), saveData (refuses empty/invalid/oddly shaped data, wipe guard: refuses to replace a file that has transactions with one that has none, atomic write via temp file + rename with retries, keeps an `.unreadable-<stamp>` copy of a broken original), dated backups in `backups/` (at most one per 10 minutes, newest 30 kept; the 10-minute rule reads the time from the backup's FILE NAME, because Windows keeps the old modified time on copies).
- `session.js` (+ `session.test.js`, 75): DataSession decides WHEN saving is allowed (only after a safe load; "choose another file" never replaces a working session; "create new" only when the file is truly missing); parseDotEnv / readDotEnvValue / pickDataPath.
- `main.js` (rewritten) + `preload.js` (rewritten) (+ `main.test.js`, 101: runs the REAL main.js against a fake electron in a temp copy of the app): problem screen messages, save-data / create-new-file / load-file / import-file / open-backups-folder / flush-done, save-on-close (page is asked to flush; 3 s fallback), https-only open-external, startup backup. REMOVED: the Claude API handler and key lookup, DevTools auto-open, the hardcoded D: path.
- `index.html` changes: full-screen "data file not found / could not be read safely" screen (saving OFF while it shows, buttons: choose another file / create new empty file (only when missing) / open backups folder); save indicator never hides a failure (SAVE FAILED - retrying, one message, retry every 5 s); pending edits flushed on close; a valid-JSON file that breaks loading now shows the problem screen instead of silent zeros; file-name tooltip shows the full path.
- Offline: `vendor/chart.umd.js` (Chart.js 4.4.1), `vendor/exceljs.min.js` (ExcelJS 4.4.0), `vendor/fonts/` (DM Sans 300/400/500/600, DM Serif Display normal+italic, DM Mono 400/500, woff2, with their SIL OFL license files); the Google Fonts link (it caused a black screen offline) and both CDN scripts are gone; a test fails if any http(s) src/href returns. `package.json` "files" packages main, preload, datastore, session, dates, bills, index.html and vendor/**/*; `npm test` script added; jsdom is a devDependency.
- `dates.js` (+ `dates.test.js`, 603 checks run once per time zone in 9 zones incl. +14h, 30-minute offsets, DST days): plain 'YYYY-MM-DD' calendar dates (no time-zone shifts); todayStr, parseDate, fmtDate, fmtDateInput, addDays, daysBetween, dayOfWeek, dueDateInMonth (day 31 clamps to month end), compare; recognises Dates from another window (cross-realm safe).
- `bills.js` (+ `bills.test.js`, 61): upcomingBills(expenses, today, days): bill due today stays; day 29-31 clamped; start/end dates respected per occurrence; biweekly needs a start date (else skipped, as before); weekly with no start date counts from tomorrow (as before, flagged for B3); unknown frequencies skipped.
- `renderer.test.js` (54; real page in jsdom with a fake electronAPI) and `pagedates.test.js` (175 checks over 5 time zones; real page, date display, evening "today", next paycheck, bills list, forecast hours).
- Page wiring: fmtDate/fmtDateInput call dates.js; upcoming30DayBills calls bills.js; nextPaycheckDate uses calendar dates (a payday that is TODAY counts as the next paycheck, "0 days", until its paycheck is approved); "Next paycheck in N days" and the "bills due within 5 days" alert count whole calendar days.
- Forecast hours: Joey works 40 hours every week now (he may go back to the alternating-Sunday 48/36 pattern next year). Forecast uses `settings.forecastFixedHours` (default 40, bad value -> 40); the old 48/36 pattern only if `settings.forecastHoursMode === 'alternating'` (legacy math kept as is; revisit when he returns to it). There is NO settings screen for these two keys yet (B4).

## 4. Test baseline at commit 0364079 (Joey's machine, all green)
datastore 58, session 75, dates 603 (9 time zones), bills 61, main 101, renderer 54, pagedates 175 (5 time zones). The datastore suite also prints two info lines (hostile reader: a few saves may report a clean failure; realistic reader: 0 failures).

## 5. Hands-on checks done on a copy of his real data (all passed)
A normal start/save/close (balances matched the old app, no DevTools, edit + quick close persisted, dated backup made); B damaged file (red screen, original file hash unchanged, "choose another file" recovered); C missing file (not-found screen, nothing created); D read-only file (SAVE FAILED - retrying, then Saved after unlock); E all 8 pages fine; offline (Wi-Fi off) charts and fonts fine; dates/paycheck form and Forecast pages looked right.

## 6. B2 DESIGN AGREED (no code yet)
- File format version 2 (`schemaVersion: 2`; the app refuses a newer version; v1 files are converted ONLY by a migration script run on a COPY, never silently by the app).
- Accounts become a list: {id, name, kind: bank | savings | credit_card | loan, role: vault | flex | funds | none, openingCents, openingDate, closed}. VAULT, FLEX, FUNDS keep roles (renamable, not deletable); other accounts can be added, renamed, closed. Credit card / loan balance = AMOUNT OWED (positive = owed), same as ASSET's convention. Default names stay: VAULT, FLEX, FUNDS, FREEDOM (Chase), SAVOR (Capital One), BREX, Car Loan.
- Money stored as integer CENTS. A transaction has NO typed balance: balance = opening + sum of its transactions. A transaction dated in the FUTURE counts only FROM its date (Joey's answer).
- A transfer creates TWO linked entries sharing an id; deleting one offers to delete both; the sign comes from the account kind (fixes the car-loan direction bug).
- FUNDS is plain savings (no Car Fund / Savings split, car fund settings removed). The car loan becomes an ordinary loan account closed at $0 (it ends in about 2 weeks; history kept, hidden when closed).
- Migration report per account: derived opening balance, detected sign convention, every transaction whose typed balance does not match the math. DEFAULT: insert a clearly labeled "Migration adjustment" entry so every account ends at exactly today's balance (Joey agreed).
- Paycheck recommendation priority (agreed earlier): FLEX allowance first, then Savings +$100 vs last time, then VAULT up to its buffer. VAULT target is 7 months of expenses + $1,500 (the code uses months+1 = 8; fix).
- Targets and accounts must be editable in the app (B4), not hardcoded.
- Plan: B2.2 a tested `ledger.js` module (cents math, balances, transfers; no page changes) -> B2.3 migration script + report on a copy -> B3 screens use the new model (amount-only entry, FUNDS savings, car loan as a loan account) -> B4 editable accounts/targets + the new paycheck order + a settings control for forecast hours -> B5 update FORGE's ASSET reader (net worth math, settings keys, fundsSubAccounts/car keys) and its tests together with the tracker -> B6 real-data check against the bank, Electron upgrade, switch-over (set FINANCIAL_DATA_PATH in shared\.env then).

## 7. Audit findings and status (from reading the code; 24 items)
FIXED: unreadable file silently wiped data (1); non-atomic save (2); lost edit on quick close (3); hardcoded path and silent new empty file (4); dates a day early and evening "today" = tomorrow (6); bill due today vanished (7); day-31 bills rolled into next month (8, plus start/end dates ignored per bill occurrence); CDN dependency / black screen offline (21); Claude API handler (22); DevTools on launch (24); forecast hours wrong for his real schedule; next-paycheck form dates a day off; "N days" off by hours; payday skipped to next week.
STILL OPEN (all addressed by B2-B4 unless noted): typed balances / backdated entries / deletes leave balances stale (10, 11); quick transfer into the car loan raises the loan and card transfers have the wrong direction (9); settings cannot be set to 0 because of `||` defaults (12); FUNDS split jumps at $1,000 boundaries and a negative FUNDS gives a negative Car Fund (13); Car Fund target hardcoded 3000 (14); groceries divided by 4.33 in FLEX but 4 in the forecast (15); expired expenses still count in the VAULT buffer and yearly/quarterly frequencies are silently ignored (16); VAULT target uses 8 months not 7 (17); floating-point money (18); negative net pay at zero hours (19); paycheck code temporarily overwrites real settings and restores them (20); IMPORT FROM OLD APP still always throws (reads the removed `conversations`) and, if fixed, would replace all data (5: left as is on purpose, to be redone in B2/B3); the unused `isAlternatingSunday` math still uses time-of-day arithmetic (legacy, only when mode = alternating).
UNCONFIRMED: item 23 — Joey's real data file may contain an old `anthropicApiKey` value (a secret scan flagged it; the file was never pushed and is gitignored). Ask him to check and delete that line; ASSET reads that file too.

## 8. Process findings
- The backup throttle read file modified times; Windows keeps the original's old time on copies, so a backup was made almost every time. Found by Joey's real backups listing; fixed (time now read from the file name) with a test that simulates Windows behaviour. Lesson: tests run on Linux hide Windows-only behaviour; always read his real output.
- One test was committed while failing (5 lines in 5 zones) because one edit had been skipped; fixed in the next commit. Remind him to run npm test and read ALL result lines before committing.
- `npm audit` shows 2 "high" items: Electron 36 (almost all advisories are for features this offline, local-only app does not use) and extract-zip (install-time tool). Decision: upgrade Electron once, right before switch-over (B6), with a hands-on check.
- `Get-Process electron` listed 5 processes from 10/18: they were his normal Electron apps, not leftovers.

## 9. Open items / next
- NEXT: B2.2 `ledger.js` (cents math, balances as of today, linked transfers, closing an account) with L1-L5 tests, no page changes.
- ATLAS 1.3a decision (pause / small steps / patch route) and the biceps-left-out rule approval are still waiting from Session 17; phone page, history analysis and all later phases unchanged.
- Add `FINANCIAL_DATA_PATH` to shared\.env only at switch-over.
- A settings screen for forecast hours / hours mode comes in B4.

## 10. How the next chat should start
1. Read this record and the project files. Clone the repo (HEAD should be 0364079 or later), `git reset --hard && git clean -fdq apps && git pull` in the sandbox before each step.
2. Ask Joey for nothing new: start B2.2 (ledger.js + tests) in the sandbox, hand him ONE small step with FIND/REPLACE or new files, and wait for his npm test output.
3. Keep every reply short with the plan position on top, and remind him to commit and push after each green step.

# FORGE — Completion Record, Session 19
*(Financial Tracker: B2.2 ledger, B2.3 migration (report, conversion, new-file save). B2 CLOSED. B3 order agreed. Last commit pushed: a3af103 on main. Paste this into the Completion Record file.)*

## 0. Where things stand
- Side project continues from Session 18: the Financial Tracker (Electron app "Vault") in `apps/financial-tracker/`. ATLAS and everything else is unchanged since Session 17 (1.3a decision, biceps-left-out rule, 1.3b, 1.4, 1.5, Phases 2-4 all still open).
- B2 (data model + migration) is CLOSED and pushed. NEXT: B3 (screens use the new model), in the order agreed in section 6.
- The OLD tracker stays his live app until B6: `D:\Projects\Financial Tracker\FinancialTracker\financial-tracker-data.json`. ASSET still reads that file. The new app only ever runs on throwaway copies.
- Item 23 (old `anthropicApiKey` in his live data file) is CLOSED: he deleted the line from the live file himself (it was an old, unused key, already deleted on the Anthropic side); verified gone from the live file and a fresh copy.

## 1. Standing rules (reconfirmed this session)
- Claude never edits his files; code arrives as whole new files or FIND/REPLACE blocks (or "select to end of file and replace") with exact PowerShell steps. Claude tests in its own sandbox clone first (mocked tests only); he runs the real checks and pastes the output.
- One small step per reply, short replies, plan position stated at the top, questions in ONE numbered list.
- Tests must be able to FAIL: Claude mutation-checks new tests by deliberately breaking the code. This session it found a surviving mutant (the same-path check was masked by the exclusive-create flag) and the test was made sensitive to the check's own message.
- After every green step: `git status`, `git add -A`, `git commit`, `git push`. Read ALL `npm test` lines before committing.
- Sandbox routine (fixes the "pull blocked by my own leftover files" slip that happened 3 times): `cd /home/claude/forge && git checkout -q . && git clean -fdq apps && git pull -q` BEFORE writing anything.
- Throwaway data for hands-on checks lives in `D:\Projects\Forge\data\ft-handson\` (gitignored): `copy.json` (copy of the live file, RECOPY before each preview because the live file changes), `converted-v2.json` (first converted file).
- Whole test command: `cd "D:\Projects\Forge\apps\financial-tracker"` then `npm test`.

## 2. What was built (all in apps/financial-tracker/, pushed)
- **ledger.js + ledger.test.js (51)** — pure money math for the v2 format. Money = whole CENTS. `toCents` (rounds, rejects junk/absurd sizes, never -0), `fromCents`, `balanceCents(data, id, asOf)`, `allBalances`, `netWorthCents`, `addTransfer` (two linked entries, new data object, refuses same/closed/unknown accounts, bad amounts/dates), `deleteTransaction` (optionally both halves), `closeAccount` (only role "none" and balance exactly 0), `validate`. Account kinds: bank, savings, credit_card, loan, receivable.
  - SIGN RULE: an entry's `amountCents` is CASH FLOW (negative = out, positive = in). Bank/savings/receivable: balance = opening + sum. Credit card/loan store AMOUNT OWED: balance = opening - sum. A balance counts entries dated from the account's `openingDate` through the as-of day (future-dated entries count only from their date). Fixes the old car-loan/card transfer-direction bug.
  - Receivable (BREX = money a friend owes him): behaves like a bank, counts as an asset.
- **migrate-report.js + test (22)** — read-only report on an old (v1) file (per-account derived opening, sign convention, typed-balance mismatches). Never writes.
- **migrate.js + migrate.test.js (56)** — converts an old file to v2 IN MEMORY and prints a preview; `--write <new.json>` saves it.
  - Rules: bank/savings/BREX amounts carry over; card/loan regular entries flip into cash-flow sign, transfers keep their sign; opening = typed balance of the first typed entry minus what the entries up to it do; if the converted math does not end on the number the OLD PAGE showed (latest typed balance by date), ONE labeled "Migration adjustment" entry is added, dated at that account's LAST entry (his choice), type `migration_adjustment`.
  - Wrong-way transfers (a card/loan transfer whose typed balance moved WITH the cash flow = the old direction bug) are KEPT exactly as the old page counted them: old effect, a `note` on the entry, not linked to the partner. Reason (found in his real rows): after each such transfer he had already corrected the balance by hand, so "fixing" the direction double-counted his fixes (it had produced adjustments of exactly twice the transfer amounts: $9,000 car loan, $153.18 card).
  - Old transfers had no link between halves: unambiguous pairs (same date, same description case/space-insensitive, equal and opposite amounts, different accounts, exactly two candidates) are linked; ambiguous ones stay plain entries.
  - Skipped (not carried over): entries that are not objects or have no `accountId` (his real file has two "Test mobile -$5" test entries of a different shape, #313/#314, which the old page never counted), bad amounts, bad dates.
  - Duplicate ids are renamed; transfer partners must exist and cancel or the link is dropped; descriptions capped at 200; other file keys (settings, paychecks, fixedExpenses, ...) are carried over untouched; `accounts`/`transactions` are replaced; `schemaVersion: 2`; a file that is already v2 is refused.
  - `writeConverted` / `--write`: NEW file only (exclusive-create flag, never overwrites; refuses input path, non-.json, missing folder, net-worth mismatch, shape problems); reads the file back and re-checks (identical content, shape, every account ends on its old page number, net worth); on a failed check it removes ONLY the file it just made. A folder or existing file with that name is refused. The old file is never touched.
- **package.json** `npm test` now runs: datastore, session, dates, bills, ledger, migrate-report, migrate, main, renderer, pagedates. (migrate files are dev tools, not in the packaged "files" list.)

## 3. His real data, as the tools found it (numbers are NOT real yet by his own statement)
- Accounts: vault, flex, funds, cc (FREEDOM, Chase), cc2 (SAVOR, Capital One), car_loan, brex. All derived openings are $0 (histories start from "Starting balance" entries; earliest 2025-11-17 on car_loan).
- Real preview on a fresh copy (2026-10-29): FLEX, FUNDS, FREEDOM $0.00, SAVOR $50.00, Car Loan $2,500.00, BREX $1,640.00 all land on the old page numbers with NO adjustment; VAULT needs one adjustment of $219.76 dated 2026-09-11 (math $2,882.67 vs old page $3,102.43). The adjustment is exactly the sum of 4 typed-balance mismatches (gaps $32.49, -$15.12, $142.39, $60.00: entries "Weekly FLEX Allowance", "Rent", "FREEDOM paid", "Physical Therapy"). Net worth $6,532.88 on both sides (MATCH), shape check clean. 485 entries written to converted-v2.json (7 accounts, 141,515 bytes).
- 4 wrong-way transfers kept (2 on FREEDOM: $60.57 on 2026-06-17, $16.02 on 2026-07-07; 2 on Car Loan: $3,000 "Car Loan Payment to Dad" 2026-06-28, $1,500 "Car Loan Paid" 2026-07-31). 31 old transfers auto-paired, 2 left as plain entries, 5 whose declared partner was missing/mismatched (incl. "Transfer to BREX -$1" and the vault halves of the two kept car-loan payments) became plain entries.
- Typed balances in the old file carry float noise (e.g. 49.27999999999997); cents rounding handles it.
- The live file changed during the session (the car loan went from $5,000 to $2,500 after a payment he made; he states $2,500 is the real remaining amount). The old copy was stale: ALWAYS recopy before a preview or the final migration.
- Old per-type sign facts (from the type-count check): banks/BREX follow one rule; cards/loans: regular entries move the typed (owed) balance WITH the amount, correct transfers INTO a card move it against the amount.

## 4. Decisions log (his answers this session)
- BREX is money a friend owes him, so it is a new account kind `receivable` (asset), NOT a debt; the old code wrongly treated it like a credit card for transfers.
- Migration adjustment entries are dated at the account's last entry (agreed: "nice suggestion").
- "Right now none of the numbers are real. I don't want anything to be real until it's fully built." The bank reconciliation (which VAULT number is right, $3,102.43 vs $2,882.67) is therefore B6, not now.
- B3 questions answered: (1) the order a-d below is OK; (2) the new app runs only on `converted-v2.json` (a throwaway copy) until B6; (3) "Migration adjustment" entries are HIDDEN in the transaction list, in a collapsed "migration" row (not shown inline).
- Carried over from Session 18 (unchanged): paycheck recommendation priority FLEX allowance first, then Savings +$100 vs last time, then VAULT up to its buffer (VAULT target 7 months of expenses + $1,500; the old code uses 8 months); FUNDS becomes plain savings (no Car Fund/Savings split, car-fund settings removed); targets and accounts editable in the app (B4); forecast hours settings control (B4); Electron upgrade once at B6; `FINANCIAL_DATA_PATH` goes into `shared\.env` only at switch-over.

## 5. Process findings / lessons
- Several of Claude's own test assertions were wrong (loose "or true"-style conditions, a wrong sign in a typo fixture, a static check that matched variable names like `renamedIds`/`unlinked`); each was caught by running the tests and mutation-checking, then tightened. Always compute real expected numbers before writing an assertion.
- Real bugs caught by tests or smoke runs before delivery: net worth computed for year 9999 (dates.js only supports up to ~2199) printed "$0.00" (now uses 2199-12-31 and prints "unavailable" if missing); the new `--write` argument parser dropped the input file name when no `--write` was given.
- Real data beat assumption twice: the "convert wrong-way transfers correctly" rule I first proposed would have double-counted his manual fixes; only reading his actual rows showed it. Read real rows before choosing a conversion rule.
- A one-off read-only inspection can be run without creating a file via a PowerShell single-quoted here-string piped to `node - "<path>"` (tested in the sandbox first).

## 6. NEXT: B3 (agreed order; one small step per reply)
- **B3a** the app loads a v2 file READ-ONLY and shows the same balances (new app, run only on `converted-v2.json`).
- **B3b** add an entry by amount only (no typed balance; balance computed by ledger.js).
- **B3c** transfers (including car loan and cards, the corrected direction), delete-one-offers-both for linked transfers.
- **B3d** FUNDS as plain savings (no Car Fund/Savings split).
- Migration adjustment entries are hidden in a collapsed "migration" row (his choice). Kept wrong-way entries carry a `note` field the screens may show.
- Then B4 (editable accounts/targets, new paycheck order, forecast-hours settings control), B5 (update FORGE's ASSET reader: net-worth math, settings keys, fundsSubAccounts/car keys, together with the tracker), B6 (real-data check against the bank, recopy the live file, Electron upgrade, switch-over).

## 7. Audit items still open (all addressed by B3/B4 unless noted)
Typed balances / backdated entries / deletes leaving stale balances (10, 11); quick transfer into the car loan raising the loan and card transfers with the wrong direction (9); settings that cannot be set to 0 because of `||` defaults (12); FUNDS split jumping at $1,000 and negative Car Fund (13); Car Fund target hardcoded 3000 (14); groceries divided by 4.33 in FLEX but 4 in the forecast (15); expired expenses still counting in the VAULT buffer and yearly/quarterly frequencies ignored (16); VAULT target 8 months not 7 (17); floating-point money (18, fixed in the new model); negative net pay at zero hours (19); paycheck code temporarily overwriting real settings (20); IMPORT FROM OLD APP still throws (5, to be redone). The unused `isAlternatingSunday` math still uses time-of-day arithmetic (legacy).

## 8. Test baseline at commit a3af103 (his machine, all green)
datastore 58, session 75, dates 603 (9 time zones), bills 61, ledger 51, migrate-report 22, migrate 56, main 101, renderer 54, pagedates 175 (5 time zones). (Datastore also prints two info lines about hostile/realistic readers; "failed" 1-2 on the hostile reader is expected and means a clean failure, not a bug.)
Commits this session: 58759e5 (ledger), e298f0d (report), d016217 (receivable kind), 244e739 (migrate.js), 316d78e (keep wrong-way entries, pairing), a3af103 (--write).

## 9. Open items
- NEXT: B3a (see section 6).
- Not yet decided: whether the 2 unpaired old transfers and 5 unlinked ones should be listed by name in the preview (small optional step).
- ATLAS 1.3a decision (pause / small steps / patch route) and the biceps-left-out rule approval (id bb167142) are still waiting from Session 17; ATLAS 1.3b, 1.4, 1.5, phone page, history analysis unchanged.
- B6 must recopy the live file, decide which VAULT number is right against his real bank, and only then set `FINANCIAL_DATA_PATH` in `shared\.env`.
- Non-ATLAS items unchanged from Sessions 15-18 (photo scan/macros, scheduler/sub-agents/skills, voice, mobile app, Autonomous Build System, STOCK/FLAME/CASE/PULSE/HEAL).

## 10. How the next chat should start
1. Read this record and the project files. Clone the repo (HEAD should be a3af103 or later) and run the sandbox routine in section 1 before touching anything.
2. Ask nothing new: start B3a (load a v2 file read-only and show the same balances) in the sandbox. First look at how `index.html` loads data, builds balances and renders the 8 pages, then hand him ONE small step with exact steps, and wait for his `npm test` output.
3. Keep every reply short with the plan position on top, and remind him to commit and push after each green step.

FORGE — Completion Record, Session 20

(Financial Tracker: B3a to B3d, the paycheck recommendation rebuild (B4d), everything saves on v2 files (B4a), Groceries “add to month”. Gemini 2.5 Flash deprecation notice and billing question. Last commit pushed: 5657e09 on main. Paste this into the Completion Record file.)

0. Where things stand
This session continued the Financial Tracker (Electron app “Vault”) in apps/financial-tracker/, the side project from Sessions 18 and 19. ATLAS and everything else are unchanged since Session 17.
Done, pushed and hands-on verified: B3a (v2 files open, balances shown), B3b (add an entry by amount only), B3c (transfers and deletes), B3d (FUNDS is plain savings), B4d (new paycheck recommendation), B4a (everything saves on v2 files), and the Groceries “add to month” feature.
Next: B4a-2 (the Update Balances button through the ledger), then B4b (accounts), B4c (editable targets), B4e (forecast hours control). Then B5 and B6 (section 9).
The new app still only runs on throwaway copies in D:\Projects\Forge\data\ft-handson\. The old tracker (D:\Projects\Financial Tracker\FinancialTracker\financial-tracker-data.json) stays Joey’s live app until the switch-over (B6). His numbers are “not real yet” by his own rule.
A new item outside the tracker: the Gemini 2.5 Flash model is retired on December 1, 2026, and FORGE needs a small dedicated step before then (section 7).
1. Standing rules (new or reconfirmed this session)
Claude never edits his files. Code arrives as FIND/REPLACE blocks (Ctrl+H, each must show “1 of 1”) or whole new files, with exact PowerShell steps. Multi-line FINDs worked. One step used a line-range replace (88 lines), with a check that the diff size matched.
One small step per reply, with the plan position stated at the top. Questions come in one numbered list. Joey answers with a matching list.
Claude builds and tests every step in its own sandbox first, on a clean copy of exactly what he has pushed. Joey runs npm test, reads all result lines, then commits, pushes, and does a hands-on check on a throwaway copy.
Mutation checking is now routine: Claude deliberately breaks the new code in several ways to confirm the tests can fail. This session it found real gaps (section 6).
Sandbox routine: cd /home/claude/forge && git checkout -q . && git clean -fdq -e node_modules apps && git pull -q. jsdom lives outside the repo (/home/claude/jsd) and is symlinked as node_modules.
After every green step: git status, git add -A, git commit, git push. Don’t commit if any line says FAIL.
Page tests that load index.html must inline every script the page now needs (dates.js, bills.js, ledger.js, v2view.js, paycheckrec.js).
Whole test command: cd "D:\Projects\Forge\apps\financial-tracker" then npm test.
2. Commits this session (all on main)
Commit	What
68e1d63, ff6bf5a	ledger.js made loadable in the page; v2view.js bridge + tests (ff6bf5a fixed my unclear export-line instruction)
9cd3231	B3a: page opens v2 files read-only, collapsed migration row
ac84fd4	B3b: ledger.addTransaction
b055afa	B3b: add-entry form saves to v2
8d93b24	B3c: ledger.deleteTransactions
1820662	B3c: transfers and deletes on v2
53dab19	B3c fix: three-button delete bar replaces the pop-up
7c7acd1	B3d: FUNDS plain savings
1d7a53b	B4d: paycheckrec.js
c2d4d10	B4d: new recommendation on the page
ff2c38e	B4a: everything saves on v2 files
5657e09	Groceries “add to month” (the first push got a GitHub 500, the retry worked)
3. How the app works now (v2 architecture)
A v2 file has schemaVersion: 2. accounts is a list, money is whole cents, and entries have no typed balance. Old v1 files still open and save exactly as before until B6.
Two copies of the data in the page: App.v2Raw is the ledger truth (accounts + transactions). App.data is the page-shaped bridge made by v2view.js (dollars, running balances, migration adjustments kept out of the normal list in migrationEntries).
Writing rules: ledger changes go through ledger.js and then App.commitV2(raw, message), which saves first and updates the screen only after a good save. A failed save changes nothing on screen.
Everything else (settings, paychecks, fixed expenses, groceries, credit scores, hidden items) is overlaid onto the file by App.v2WithExtras(raw) at every save. App.adoptSavedV2(saved) keeps edits typed during a save.
App.editSeq counts edits, so an edit made while a save runs stays marked as unsaved. App.v2Busy stops an autosave and a ledger save from overlapping (the second one waits or says “Still saving”).
Money math lives in pure modules: ledger.js, v2view.js, paycheckrec.js.
4. What was built, step by step

B3a, v2 opens and shows the same balances (v2view.js, pagev2.test.js). The converter turns a v2 file into the shape the existing pages read. A Ledgers row “Migration adjustment · N entries” is collapsed by default and click-to-open, which was his choice. A card or loan’s page amount follows the old convention. Wrong-way kept entries carry a note.

B3b, add an entry by amount only (ledger.addTransaction, pagev2add.test.js). The Inputs form on a v2 file shows a read-only “Balance After (calculated)”, hides the Type box, and shows a “Future date: it counts in balances from …” note. Amounts are cash flow: + money in, − money out, on every account (spending on a card is negative). The result is checked in the ledger. Adding saves first, and a double click saves one entry.

B3c, transfers and deletes (ledger.deleteTransactions, pagev2xfer.test.js).

Quick Transfer lists every open account in both From and To (cards, loans and BREX too), default VAULT → FLEX, and creates two linked halves. Paying a card lowers what is owed (the old direction bug is fixed). Moving money out of a card is allowed with no special handling.
Delete Selected asks “Delete N?” as before. If a selected entry is half of a transfer, a bar above the table offers Delete both sides / Delete only the selected / Keep everything.
Deleting only one half turns the other into an ordinary entry (its link is cleared) so the file stays valid.
Migration adjustments cannot be deleted from the page.

B3d, FUNDS as plain savings (pagev2funds.test.js). On v2 the dashboard shows one FUNDS balance with no Car Fund / Savings Fund split cards (hidden), and the Settings page has no Car Fund boxes. v1 keeps the old split.

B4d, the paycheck recommendation (paycheckrec.js, pagerec.test.js). Pure whole-cents math, in this order:

FLEX gets its allowance (capped at the pay).
FUNDS is topped up so it ends $100 higher than it was at the previous approved paycheck. If there is no earlier approved paycheck, it is compared with FUNDS now.
VAULT is filled up to its target.
Anything left goes to FUNDS.
FLEX + FUNDS + VAULT always equal the net pay. The Car Fund line is gone from the cards. The old 88-line function was removed.
New helpers: App.calc.fundsAsOf(date) (FUNDS at the end of a day, using the ledger on v2) and App.calc.previousApprovedPaycheck(paycheck) (strictly earlier date).
VAULT target fixed: months × monthly expenses + $1,500. The old code used months + 1 (8 instead of 7), so the target drops by about one month of expenses. The $1,500 is fixed, not a setting.

B4a, everything saves on v2 (pagev2extras.test.js). Settings, paycheck approvals, fixed expenses, groceries, credit scores and hidden items now save on v2 files. The ledger part of the file is never touched by those saves (tested byte for byte, including files with migration adjustments). The _v2ReadOnly flag is gone. Dashboard → Update Balances is switched off on v2 with the message “Update Balances is not available on v2 files yet: add an entry instead.”

Groceries “add to month” (pagegroceries.test.js). Each month row has an “Add to month” box and a + Add button (Enter works too). The amount is added to the month’s total in whole cents (0.14 + 0.01 = 0.15 exactly). A negative amount takes money off (a refund). It is refused if it would go below 0, or if the amount is blank, zero, text or absurd. The Total box still replaces the total, as before. It works on v1 and v2 and redraws the Average card.

5. Decisions log (Joey’s answers)
B3a: converter approach (not a rewrite of every screen). The new app opens both v1 and v2 files. The migration adjustment is hidden in a collapsed row now, not later.
B3b: v2 files were read-only except adding an entry (this later changed with B4a). Amounts typed as cash flow. A future-date note is shown. Old v1 files keep the typed-balance form until B6. Nothing extra wanted for save behavior.
B3c: keep the existing Quick Transfer box. Positive amounts, direction from From/To. Moving money out of a card is allowed. Deleting asks yes/no about the other half first (later turned into three buttons). Deletes are saved.
B3d: FUNDS shows just its balance, with no target or progress bar. The money that went to the Car Fund after the loan ends is simply deleted, not redirected. The Car Fund settings boxes are hidden on v2. The car loan account stays at its balance for now.
B4: the paycheck recommendation comes first, the rest is fine. New accounts will be cards and loans, with dashboard cards. Savings means (c) FUNDS ends $100 higher than at the last approved paycheck. Extra goes to FUNDS when VAULT is full. The $1,500 stays fixed. The forecast-hours control is two things: an hours-per-week box (default 40) and a switch for the old alternating 48/36 pattern.
Carried over: FUNDS has no sub-accounts, targets and accounts should be editable in the app (B4), the Electron upgrade happens once at B6, and FINANCIAL_DATA_PATH goes into shared\.env only at switch-over.
6. Real bugs and lessons
ledger.js export line: my “replace from here to the end of the file” instruction left part of the old export list on line 175, so all tests failed. Fixed in ff6bf5a. Lesson: give explicit, bounded edits.
Dangling transfer link: deleting one half of a transfer left the other pointing at a missing partner, which the file’s own shape check flags as invalid. The new deleteTransactions clears the link.
“Saved ✓” never showed: the page redrew after setting the indicator. Fixed by redrawing first.
Reported “delete selected only not working”: I couldn’t reproduce it (the file evidence was inconclusive, and Joey said both pop-up answers worked). Because an OK/Cancel pop-up is easy to misread, it was replaced by the three-button bar.
Lost-edit bug found before delivery (B4a): a setting changed while an entry was saving was lost, and the “unsaved” flag was wrongly cleared. Fixed with editSeq and adoptSavedV2. A second watchdog was added to the test, since a hang used to exit silently.
Mutation checking found real test gaps: the real Add Transaction and Transfer buttons were never exercised (my tests called the v2 functions directly), same-day paychecks, the “dirty during autosave” case, and a decimal-math trap (0.14 + 0.01). Each got its own test.
Test lessons: several of my own assertions were wrong (arithmetic slips, an impossible UI scenario, test data that didn’t create the migration adjustment). Compute expected numbers first. A “both halves selected” check was removed from the page test because the Ledgers page shows one account at a time. The ledger test covers it.
A multi-line replacement diff came out as 37/88 instead of my 36/87. It was harmless (tests were green).
GitHub returned an “Internal Server Error” on a push. The retry later worked. The commit was never lost.
Not changed: after typing a new number in the Groceries Total box, the Average card refreshes only when you leave the page (it always worked that way, and Joey hasn’t asked for the change).
7. Gemini 2.5 Flash deprecation (email dated Nov 2, 2026) and billing
The email: gemini-2.5-flash stops being a separate model on Dec 1, 2026 and is redirected to gemini-3.5-flash-lite. Plain text and multimodal requests keep working. Function calling, hand-built multi-turn history, and custom thinking or sampling settings must be reviewed.
From Google’s migration guide (via search): the new models drop the sampling settings (temperature, top_p, top_k) and prefilled model turns. A request whose last turn is a “model” turn returns 400. Flash-Lite defaults to “minimal” thinking. The guide recommends medium for some tasks.
FORGE’s exposure is one place: shared/model_client.py. It hardcodes GEMINI_MODEL = "gemini-2.5-flash", stream_gemini sends temperature=0.7, and it builds the chat history by hand (user/model roles).
Main risk is quality, not breakage: Flash-Lite is a smaller model. Personalities, ATLAS’s plan builder and JSON, exercise drafts and note reading may behave differently, so the real-model L3 tests must be re-run and read.
Not affected: the Financial Tracker (no Gemini), ASSET (local-only), anything on local Ollama, the paid Claude tier. The old NEXUS SYSTEM also uses Gemini 2.5 Flash and may use function calling, so it is probably more exposed (low urgency, since he mostly uses its companion apps).
Planned step (before Dec 1, after the tracker work): change the model name, remove temperature, add a guard so history can never end on a model turn, choose a thinking level, re-run and read the real-model tests for CIPHER, NEXUS and ATLAS, and check in AI Studio which models his free key can use.
Billing (answer given): it should stay on the free tier. Billing only starts if he turns it on in his Google project. Third-party sources say Flash-Lite is free, with about 10 requests per minute and 500 per day, while the bigger Flash models allow only about 20 per day. One catalog lists 30 per minute and 1,500 per day, so the sources disagree. He should read his real limits in AI Studio. Extra keys in one project don’t multiply the quota. Free-tier content may be used to improve Google’s products (already accepted for ATLAS plan requests, and the reason ASSET and HEAL stay local). If he ever paid, Flash-Lite costs $0.30 per million input tokens and $2.50 per million output tokens. A “429” error means he hit a rate limit and is not a bug. Claude did not read Google’s official pricing page directly, only summaries.
8. Test baseline at commit 5657e09 (Joey’s machine, all green)

datastore 58, session 75, dates 603 (9 time zones), bills 61, ledger 51, v2view 20, paycheckrec 33, ledger-add 34, ledger-delete 19, migrate-report 22, migrate 56, main 101, renderer 54, pagev2 14, pagev2add 33, pagev2xfer 35, pagev2funds 14, pagev2extras 34, pagegroceries 43, pagerec 48, pagedates 175 (5 time zones). The datastore suite also prints two info lines (hostile reader: “failed” 1 or 2 is expected and means a clean failure).

Files new this session (apps/financial-tracker/): v2view.js, paycheckrec.js, and tests v2view, ledger-add, ledger-delete, paycheckrec, pagev2, pagev2add, pagev2xfer, pagev2funds, pagev2extras, pagerec, pagegroceries. Changed: ledger.js (UMD wrapper, addTransaction, deleteTransactions), index.html, package.json, and the older page tests that said “everything else is read-only.”

9. Open items / next
B4a-2, Update Balances through the ledger. Claude proposed recording a correction as an ordinary entry named “Manual Balance Correction”, dated today, which shows in the account’s ledger and can be deleted like any other. Joey has not answered yet. Cards and loans store the amount owed, so the correction sign flips there.
B4b, accounts: rename (VAULT, FLEX and FUNDS can be renamed but never deleted or closed), add a card or loan, close an account at $0, with dashboard cards for new accounts.
B4c, editable targets (VAULT months, FLEX floor and so on). The $1,500 stays fixed.
B4e, forecast hours control: an hours-per-week box (default 40) and a switch for the alternating 48/36 pattern.
B5: update FORGE’s ASSET reader (net worth math, settings keys, the car/funds keys) together with the tracker, and tests.
B6: recopy the live file, reconcile against the real bank (VAULT shows $3,102.43 on the old page vs $2,882.67 in the math, from Session 19), Electron upgrade, set FINANCIAL_DATA_PATH in shared\.env, switch over, and remove the legacy v1 code (the hidden funds-split grid, the old form paths).
Gemini step before Dec 1 (section 7), and check his real free-tier limits in AI Studio.
Unchanged from Sessions 15 to 17, not started: ATLAS 1.3a decision (pause / small steps / patch route), the pending “leave biceps out” rule (id bb167142), 1.3b, 1.4, 1.5, the phone page, history analysis, and Phases B to D of the roadmap.
Small optional item: make the Groceries Average card refresh right after typing in the Total box.
10. How the next chat should start
Read this record and the project files. Clone the repo (HEAD should be 5657e09 or later) and run the sandbox routine in section 1.
Ask Joey nothing new except whether the “Manual Balance Correction” idea is fine, then build B4a-2 in the sandbox. Hand him one small step with exact steps, and wait for his npm test output.
Remind him of the Gemini step before December 1, and keep every reply short with the plan position on top.

# FORGE — Completion Record, Session 21
*(Financial Tracker: Update Balances through the ledger (B4a-2), accounts feature (B4b, steps 1 to 3), editing fixed expenses (B4c step e); the Gemini 3.6 swap with fallback, thinking level and the NEXUS search fix; Spec Kit research. Last commit pushed: 84c8e59 on main. Paste this into the Completion Record file.)*

## 0. Where things stand
- Financial Tracker (Electron "Vault", `apps/financial-tracker/`), side project since Session 18. Done and hands-on verified: B4a-2, B4b (accounts), B4c step (e). Remaining: B4c (a) to (d), B4e forecast-hours control, B5 (ASSET reader), B6 (real-data check, Electron upgrade, switch-over).
- The new app still runs only on throwaway copies in `D:\Projects\Forge\data\ft-handson\` (`converted-v2.json` is the source; copy it to `v2-try.json` before each hands-on). The OLD tracker is his live app until B6 (`D:\Projects\Financial Tracker\FinancialTracker\financial-tracker-data.json`). His car loan is paid off (2026-11-07): the old live tracker still has to be updated by him.
- Gemini swap is DONE (see section 4). ATLAS, CIPHER, NEXUS, ASSET, DRIVE are otherwise unchanged since Sessions 15 to 17. ATLAS 1.3a (rules in plans), the pending "leave biceps out" rule (id bb167142), 1.3b, 1.4, 1.5, the phone page, history analysis and all later phases are STILL OPEN (see Session 17).
- He wants to use Spec Kit (section 6).

## 1. Standing rules (new or reconfirmed this session)
- Claude never edits his files. Code arrives as FIND/REPLACE blocks (Ctrl+H, each must say "1 of 1"), whole new files, or (rarely) a line-range replacement with a `git diff --stat` size check. Exact PowerShell steps. One small step per reply, plan position at the top, questions in ONE numbered list. He replies with a matching list.
- Claude builds and tests every step first in its own sandbox clone, on exactly what he has pushed. He then runs `npm test` (tracker) or the Python suites, reads ALL lines, commits and pushes, and does a hands-on check on a throwaway copy. Real-model (L3) runs are his; he pastes the output and Claude reads it.
- Mutation checking is routine: Claude deliberately breaks new code in several ways to prove the tests can fail; equivalent mutants are named as such.
- Sandbox routine (the old one blocked `git pull` three times with Claude's own leftover files): `cd /home/claude/forge && git checkout -q . && git clean -fdq -e node_modules apps shared agents && git pull -q`. jsdom lives outside the repo (`/home/claude/jsd`) and is symlinked as `apps/financial-tracker/node_modules`. Python side: `pip install --break-system-packages filelock google-genai anthropic ollama google-search-results chromadb python-dotenv pyright`. Sandbox has no Ollama: `agents.cipher.test_cipher_memory_l4_l5` (7/11), `agents.nexus.test_nexus_memory_l4_l5` (9/13) and `shared.test_model_client_l4_l5` (6/8) fail identically with and without any change there; they are green on his machine.
- Claude must NEVER run commands that stop his other programs, and must not chain many silent steps.
- After a green step: `git status`, `git add -A`, `git commit`, `git push`. Do not commit if any line says FAIL. If his pasted output stops before the commit, ask whether he committed.
- Remind him: save with Ctrl+S (a white dot on the tab means unsaved); never paste edit text into the terminal; `python -c ...` does NOT find his `.env` (the key-loading library only looks in the current folder in that mode; his `.env` is `D:\Projects\Forge\shared\.env`), so key-needing checks run as `python -m module` files.
- Pylance zero-warnings preference: Claude checks new Python with `python3 -m pyright <files>` in the sandbox (0 errors) before handing it over.
- Page tests that load `index.html` inline `dates.js`, `bills.js`, `ledger.js`, `v2view.js` (and any later script the page needs).

## 2. Commits this session (all on main)
Tracker: 28a575e (B4a-2 step 1: ledger.correctBalances), 4c6de99 (step 2: Update Balances on v2), 2f161ff (B4b step 1: ledger rename/add/reopen, close guard, early-date refusal), 9bae6b8 and 7530f9d (B4b 2a: account lists follow the file, then the missing npm test entry), 5875038 (2b: Dashboard cards and alerts), 657fb13 (step 3: Accounts card on Settings), 84c8e59 (B4c step e: edit fixed expenses).
Gemini and NEXUS: 56ca1b6 (model_client swap), 780002d (Pylance fixes), 703215f (NEXUS search note + agents L3 script).

## 3. Financial Tracker: what was built
- ledger.js (pure, cents): `correctBalances(data, targets, date)` records one ordinary visible entry per changed account named "Manual Balance Correction", dated today, type "correction"; all or nothing; cards and loans use the AMOUNT OWED meaning; refuses closed/unknown/duplicate accounts and non-whole cents. `renameAccount` (name tidied, 1 to 40 chars, unique ignoring case incl. closed accounts; VAULT/FLEX/FUNDS renameable, roles and ids kept). `addAccount` (credit_card or loan only; opening = amount owed on the chosen date; id letters/digits). `reopenAccount`. `closeAccount` now also refuses an account with entries dated after the as-of day. `addTransaction` and `addTransfer` refuse a date before an account's start date (it would silently not count).
- index.html: `App.accountRows(includeClosed)`, `App.esc`, `App.acctName`; Update Balances boxes, Add Entry account box, Ledgers tabs follow the real account list (v2 only; old files keep the fixed seven); account names are escaped everywhere. Dashboard: cards for FREEDOM/SAVOR/BREX/Car Loan use real names and disappear when closed; every added account gets a card ("Credit card" / "Remaining balance", "Balance owing" / "Paid off") after the Car Loan card; alerts for added cards that owe money. Settings: a new Accounts card after "Save All Settings" (rename, close only at exactly $0.00 and only role "none", reopen, add credit card/loan with a "balance as of" date); each action is one saved change through `App.commitV2`. Fixed expenses: every row has Edit beside the ×; saving updates in place (fields the form does not show are kept); names escaped in list and form (editing `Bob's "car"` used to cut the name at the quote); due day must be 1 to 31; end date not before start date; saving a deleted expense says so; numeric ids work.
- Known and unchanged: the Settings page redraws after account actions (unsaved typing in the boxes above is lost; the card says to click Save All Settings first); the Groceries Average card refreshes only when leaving the page; dashboard titles for VAULT/FLEX/FUNDS are still fixed text (their new names show only in lists and ledgers, per his choice); `Update Balances` on v1 files is unchanged.
- Test baseline at 84c8e59 (28 suites, his machine, all green): datastore 58, session 75, dates 603 (9 time zones), bills 61, ledger 51, v2view 20, paycheckrec 33, ledger-add 34, ledger-correct 36, ledger-accounts 56, ledger-delete 19, migrate-report 22, migrate 56, main 101, renderer 54, pagev2 14, pagev2add 33, pagev2xfer 35, pagev2funds 14, pagev2extras 33, pagev2balances 30, pagev2accounts 17, pagev2dash 12, pagev2settings 45, pagev2expenses 51, pagegroceries 43, pagerec 48, pagedates 175 (5 time zones). Command: `cd "D:\Projects\Forge\apps\financial-tracker"` then `npm test`.

## 4. Gemini swap (shared/model_client.py) and NEXUS
- Reason: gemini-2.5-flash retires 2026-12-01 (auto-redirect to gemini-3.5-flash-lite). His installed google-genai is 2.8.0 (supports `thinking_level`). Only `shared/model_client.py` calls Gemini. ASSET (local-only) and the paid Sonnet tier are unaffected. The OLD NEXUS SYSTEM still uses 2.5 Flash (not touched).
- Built: `GEMINI_MODEL` (default gemini-3.6-flash), `GEMINI_FALLBACK_MODEL` (default gemini-3.5-flash-lite; empty turns it off), `GEMINI_THINKING_LEVEL` (minimal/low/medium/high, default low). Optional lines in `D:\Projects\Forge\shared\.env`, change the word and restart the chat. No temperature (3.x ignores it). A 429 or 503 BEFORE any text goes to the fallback with the same request; the resting model is skipped for 5 minutes; `LAST_GEMINI_MODEL` records who answered and a warning is logged; errors after text started, 400/401/403/404 and non-Google errors are raised as they are; both models out means a loud error. Guard: history must end on a user turn (clear ValueError, nothing sent). A bad thinking level is a ValueError.
- His AI Studio limits (screenshots): 3.6 Flash 5 requests/min and 20/day; 3.5 Flash-Lite 10/min and 500/day; plan shows Free tier (no billing). Expect the fallback to be used often after the first 20 requests a day.
- Tests: `shared.test_gemini_client` 45/45 (mocked); real-model files `shared.test_gemini_client_l3` and `shared.test_gemini_agents_l3`. Real runs read and good: both models answered, strict JSON, multi-turn memory, thinking levels (0.4 s / 0.8 s / 1.2 s for minimal/low/medium), ATLAS plan builder JSON, exercise how-tos 38/38, coaching 44/44, library commands 12/12, CIPHER on free_cloud, NEXUS ordinary chat.
- Real bug found by the real model: NEXUS's unchanged prompt says "TOOL COMMANDS — YOU MUST USE THESE" including SEARCH_WEB, but FORGE already searches every message; Gemini 3.6 wrote a SEARCH_WEB line instead of answering. Fix: `SEARCH_DONE_NOTE` added by `stream_nexus` when the search succeeded and the message is not routed to CIPHER (never when the search failed). `agents.nexus.test_nexus_search_note` 17/17. After the fix the real weather answer was correct.
- Observations, no action: Gemini coaching replies are calmer and less sweary than the Goggins persona (he said leave it for now; a prompt edit means re-running the real-model files). ATLAS and DRIVE ORDINARY chat on Gemini 3.6 have not been read yet (read them during normal use). ATLAS plans still print the old temporary "check with your physical therapist" note (ATLAS 1.3a, unrelated to Gemini).
- Regression: whole Python suite green on his machine (`suites not fully green: 0`) after 56ca1b6; new counts: shared.test_gemini_client 45, agents.nexus.test_nexus_search_note 17.

## 5. Decisions log (his answers)
- B4a-2: corrections are ordinary visible entries dated today; card/loan boxes mean amount owed.
- B4b: Accounts box on Settings; only credit card or loan can be added; closed accounts hidden from Dashboard, Transfer, Update Balances (history under the Accounts card, with Reopen); VAULT/FLEX/FUNDS renameable only in lists/ledgers for now; new accounts count in net worth and get Dashboard cards.
- Order: Gemini swap first (done), then Tracker B4c.
- B4c: all four fixes wanted: (a) settings can be 0, validated; (b) hide Car Loan/Car Fund settings on v2 files; (c) VAULT target must ignore ended expenses and count yearly/quarterly ones; (d) groceries divided by 4 EVERYWHERE (FLEX allowance and the Forecast; today FLEX uses 4.33, Forecast 4), show before/after numbers on his copy first. Plus edit-in-place for fixed expenses (DONE).
- B4c (a) answers: a BLANK settings box counts as 0; ranges accepted: hourly rate above 0; retirement 0 to 100; VAULT months 0 to 36 whole; card due and statement days 1 to 31 whole; everything else 0 up to 1,000,000; overtime and night-shift should be PERCENTAGES (exact meaning still to confirm: 150% vs +50%; today stored as multipliers like 1.5). "All or nothing" rule: if any box is bad, nothing saves and the message names the box. No other settings he wants at 0 off the top of his head.
- Gemini: 3.6 Flash first, automatic fallback to 3.5 Flash-Lite; thinking level default low with a .env toggle; OK to switch before Dec 1; leave the ATLAS tone for now.
- Carried over: forecast-hours control = hours-per-week box (default 40) plus a switch for the old alternating 48/36 pattern; Electron upgrade once at B6; `FINANCIAL_DATA_PATH` goes into `shared\.env` only at switch-over; the real bank reconciliation (VAULT $3,102.43 old page vs $2,882.67 in the math, Session 19) is B6.

## 6. Spec Kit (github/spec-kit)
- Facts checked in the cloned repo (2026-11-06 commit, version 1.3.3.dev0): MIT licence (Copyright GitHub, Inc.). Needs Python 3.11+, uv and a supported AI coding agent (Claude Code key `claude`, Copilot `copilot`, Gemini, Cursor, Codex and more; `specify integration list` shows keys). Install: `uv tool install specify-cli` (docs recommend pinning a release tag `--from git+https://github.com/github/spec-kit.git@vX.Y.Z`). Windows uv install: `winget install --id=astral-sh.uv -e` or the PowerShell installer, then open a NEW terminal. New project: `specify init <name> --integration <key>`; existing: `specify init --here --integration <key>` (adds `.specify/` and agent command files). Stages run INSIDE the agent's chat: constitution (once), specify, clarify, plan, checklist, tasks, analyze, implement, converge. Spelling `/speckit-specify` (Copilot, Claude skills) or `/speckit.specify`; Codex uses `$speckit-specify`. Files: `.specify/memory/constitution.md`, `.specify/templates/` (spec, plan, tasks, checklist, constitution templates and command files), features under `specs/NNN-name/` (spec.md, plan.md, tasks.md).
- Catch: its implement stage has an agent edit files, which conflicts with the standing rule (Claude never edits his files; FIND/REPLACE + L1-L5). Do NOT run `specify init` inside the public Forge repo for now.
- Recommended plan given: (1) a trial in `D:\Projects\speckit-trial` outside Forge; (2) then adapt the document discipline (spec, plan, tasks, analyze-style consistency check) to the chat workflow, saving per-feature Markdown under `Documents\specs\<feature>\` while implementation stays FIND/REPLACE + tests. Also relevant to the NEXUS legion briefing loop (Phase D).
- Waiting on his answers: which coding agent he has; trial or skip straight to adapting templates.

## 7. Open items
- NEXT BUILD: Tracker B4c (a) settings validation (see section 8), then (b) hide Car Loan/Car Fund settings on v2, (c) VAULT target ignoring ended expenses and counting yearly/quarterly (the expense form only offers monthly/biweekly/weekly: decide whether to add them), (d) groceries /4 with before/after numbers. Then B4e forecast hours control, B5 (update FORGE's ASSET reader: net-worth math, settings keys, funds/car keys, with its tests), B6.
- Audit items still open from Session 18/19 (most are covered by B4c/B4e): settings cannot be 0 (a), FUNDS/car fund leftovers (b), expired expenses and yearly/quarterly in the VAULT buffer (c), groceries /4.33 vs /4 (d), negative net pay at zero hours, paycheck code temporarily overwriting settings, IMPORT FROM OLD APP still throws (redo in B6), legacy `isAlternatingSunday` time-of-day math.
- Optional small items: Groceries Average card refresh while typing; Dashboard titles for renamed VAULT/FLEX/FUNDS.
- ATLAS/others unchanged: 1.3a decision (pause / small steps / patch route), biceps rule id bb167142, 1.3b, 1.4, 1.5, phone page, history analysis, photo scan, macros, scheduler/sub-agents/skills, reel extractor, STOCK/FLAME/CASE/PULSE/HEAL, the legion, dashboard, voice, mobile.
- Read ATLAS and DRIVE ordinary chat on Gemini 3.6 when convenient.

## 8. How the next chat should start
1. Read this record and the project files. Clone the repo (HEAD should be 84c8e59 or later) and run the sandbox routine in section 1. Install jsdom as described.
2. Ask him only: (a) the overtime / night-shift percentage meaning (150% = time and a half, or +50%?), (b) which coding agent he has for Spec Kit and whether to do the trial. Then build B4c (a) in the sandbox.
3. B4c (a) design: Settings > "Save All Settings" currently uses `parseFloat(...)||old`. Replace it with ONE validate-everything step over these boxes: s-rate (above 0), s-ot and s-ns (percentages), s-benefits, s-other, s-flexfloor, s-carloan, s-carmin and s-cartarget (only if present), s-carloaninitial, s-cclimit, s-cc2limit, s-brexstart (0 to 1,000,000), s-ret (0 to 100), s-vaultmonths (0 to 36 whole), s-ccdue, s-ccstmt, s-cc2due, s-cc2stmt (1 to 31 whole), s-sundaystart (a date). Blank counts as 0 (except rate and the day fields, which are never blank: say so). If any box is bad, save nothing and name the box. Settings stay stored as today (decide whether percentages are stored as multipliers and only DISPLAYED as percent; page and paycheck math must not change meaning). New page test `pagev2settingsave.test.js`; keep every walkthrough step explicit; one small step per reply; remind him to commit and push after each green step.

# FORGE — Completion Record, Session 22
*(Financial Tracker: B4c finished (settings checker, VAULT card/target rules, car loan on v2, yearly/quarterly bills, weekly rule x4.33 / divide-by-4), read-only numbers helper, B4e design answered. Spec Kit trial closed. Last commit pushed: e80280f on main. Paste this into the Completion Record file.)*

## 0. Where things stand
- Everything this session was the Financial Tracker (Electron "Vault", `apps/financial-tracker/`), the side project from Sessions 18 to 21. ATLAS, CIPHER, NEXUS, ASSET, DRIVE and the Gemini swap are unchanged since Session 21 (ATLAS 1.3a decision, the pending "leave biceps out" rule id bb167142, 1.3b, 1.4, 1.5, phone page, history analysis are all STILL OPEN, see Session 17).
- **B4c is CLOSED** (a settings checker, b car-loan boxes on v2, c VAULT target + yearly/quarterly, d weekly division). **NEXT: B4e** (forecast-hours control), design answered (section 6), then **B5** (update FORGE's ASSET reader) and **B6** (real-data check, Electron upgrade, switch-over).
- The new app still runs only on throwaway copies in `D:\Projects\Forge\data\ft-handson\` (`converted-v2.json` is the source; copy it to `v2-try.json` before each hands-on). The OLD tracker (`D:\Projects\Financial Tracker\FinancialTracker\financial-tracker-data.json`) stays his live app until B6. His car loan is paid off (2026-11-07); the old live tracker still has to be updated by him.
- Spec Kit trial CLOSED: he has the free Claude plan only, so Claude Code is not available and he does not want API billing. `specify-cli` 1.3.2 is installed and `D:\Projects\speckit-trial` exists (throwaway, can be deleted). Spec Kit is used only as document discipline in chat (spec, plan, tasks); a Spec-Kit-style spec was written for B4c to B4e and answered.

## 1. Standing rules (new or reconfirmed this session)
- Claude never edits his files. Code arrives as FIND/REPLACE blocks (Ctrl+H, regex OFF, each must say "1 of 1"), whole new files, or whole-file replacement (Ctrl+A, paste) with exact PowerShell steps. One small step per reply, plan position at the top, questions in ONE numbered list (he answers with a matching list).
- **NEW: every FIND and REPLACE goes in its own fenced code block.** An inline-code REPLACE that contained backticks got cut off once and left a broken page (blank app, "App is not defined" in renderer.test). Large test files are given as whole files; Claude prints them from the sandbox so nothing is retyped.
- **NEW: before `npm test`, he runs `git diff --stat`** and compares it with the expected size Claude states. If far off, stop and paste.
- **NEW: commit messages use SINGLE quotes in PowerShell** (double quotes turned `$1,000` into `,000` once).
- **NEW: `npx electron .` must be run from `D:\Projects\Forge\apps\financial-tracker`** (running it from the repo root gives "Unable to find Electron app").
- Claude builds and tests every step in its own sandbox clone first (mocked/jsdom only), mutation-checks new tests by deliberately breaking the code (and says which survivors are equivalent), runs the full `npm test`, then hands over. Mutation anchors must be unique (twice a mutation silently did not apply because the line occurs twice).
- He runs `npm test`, reads ALL lines, commits, pushes, and does a short hands-on on a throwaway copy. Do not commit if any line says FAIL.
- Sandbox routine: `cd /home/claude/forge && git checkout -q . && git clean -fdq -e node_modules apps && git pull -q`. jsdom lives outside the repo: `mkdir -p /home/claude/jsd && cd /home/claude/jsd && npm init -y && npm install jsdom@30`, then `ln -sfn /home/claude/jsd/node_modules /home/claude/forge/apps/financial-tracker/node_modules`. Keep any unsent work in /tmp before `git clean`.
- Page tests that load `index.html` inline `dates.js`, `bills.js`, `ledger.js`, `v2view.js`, `settingscheck.js`, `paycheckrec.js` (a new script the page needs must be added to every such test's list, or put in an already-loaded module like `bills.js` to avoid touching 14 files).
- Hands-on routine (v2 copy): `Copy-Item "D:\Projects\Forge\data\ft-handson\converted-v2.json" "D:\Projects\Forge\data\ft-handson\v2-try.json" -Force`, `cd "D:\Projects\Forge\apps\financial-tracker"`, `npx electron . --data-file "D:\Projects\Forge\data\ft-handson\v2-try.json"`.
- Read-only numbers helper: `node numbers.js "<data file>"` prints groceries average, monthly costs, weekly fixed costs, FLEX allowance, VAULT target and Forecast VAULT after week 1 and week 52. It never saves (tested byte for byte). Use it for any before/after check.
- Whole test command: `cd "D:\Projects\Forge\apps\financial-tracker"` then `npm test`.
- Tests must be able to FAIL; several of Claude's own checks were found to be vacuous (a check matching the same sentence inside the page's script text, a "noise" test that produced no noise, a `true : true` assertion) and were fixed. Page-text checks must strip `<script>` elements first.

## 2. Commits this session (all on main)
3c62b90 settings checker module; 7a1c110 Settings page wired to the checker; e9f2eae VAULT card Safe once VAULT reaches the target; d4c1e03 settings page test; 8fd0894 Car Loan boxes hidden on v2; 00cc261 Car Loan card shows balance only and Forecast loses its Car Loan column on v2; 3dfd485 yearly/quarterly bills in Upcoming Bills; 5b63f42 monthly cost for the VAULT target; da175a1 weekly x4.33 correction; a3636a9 VAULT target rounds up to the next $1,000; 5746640 Yearly/Quarterly in the expense form; 8087dcc tests for the Forecast table and Dashboard alert; a7f7adb numbers.js helper; e80280f divide-by-4.
(3c62b90 also committed the Completion Record file edit with Session 21.)

## 3. What was built (apps/financial-tracker/)
- **settingscheck.js + settingscheck.test.js (72)** pure checker for the Settings boxes. Blank = 0 except required boxes (hourly rate, the four card due/statement days). Ranges: rate above 0 up to 1,000,000; Retirement 0 to 100; VAULT months any whole number from 0 up (no top limit); card days whole 1 to 31; everything else 0 to 1,000,000; money and percent boxes at most 2 decimals (refused, never silently rounded); real calendar date for the Sunday start date (blank keeps the old one). Overtime and night shift are TYPED as percentages (150) and STORED as multipliers (1.5), `toPercentText` shows them (10.1% becomes exactly 0.101). ALL OR NOTHING: if any box is bad, nothing saves, the red toast says "Not saved. <box>: ...". Optional boxes (Car Fund Minimum/Target, Car Loan Monthly Target/Initial Balance) are skipped when absent, so a v2 save never resets hidden values to 0. The page reads each box through `validity.badInput` (browsers report non-number text as blank).
- **Settings page** (`Views.settings.save`) uses the checker; Car Loan boxes and the Car Fund row are hidden on v2 files (v1 unchanged).
- **VAULT card/target:** status checks "at or above the target" first (Safe), then Critical under 2 months of expenses, Low under 6, otherwise In Progress. The target = months x monthly cost + 1,500, rounded UP to the next $1,000 (an exact multiple stays; cents are rounded first so float noise cannot push it up). With 0 months the target is 2,000.
- **Car loan on v2:** Dashboard card shows only the owed amount ("Paid off" at $0, no bar, no Target line); Forecast table drops the Car Loan column (five-column layout class `five`); the Forecast assumes no payoff on v2.
- **bills.js** now also exports `monthlyAmount` and `monthlyTotal`; `upcomingBills` handles `yearly` (every year on the Start Date's month/day) and `quarterly` (every 3 months on that day; days a month lacks clamp to the last day; Feb 29 yearly falls on Feb 28 in normal years; start date required, otherwise skipped; end date respected).
- **Expense form:** Frequency offers Monthly, Biweekly, Weekly, Quarterly, Yearly; a hint says yearly/quarterly need a Start Date; saving one without it is refused; the list shows `yearly · from <date>`.
- **The weekly rule (his words, now enforced):** weekly expense x **4.33** when multiplying up to a month; a month = **4 weeks when dividing** down. Monthly cost: weekly x4.33, biweekly x26/12, quarterly /3 (a $300 quarterly bill = $100 a month), yearly /12; ended expenses (end date before today) are skipped, expenses that have NOT started yet still count. Weekly cost (Forecast `weeklyFixedExpenses`): monthly /4, biweekly /2, weekly as is, quarterly /12, yearly /48 (keeps its older rule that skips ended AND not-yet-started). FLEX grocery share /4; v1 car payment /4; the Forecast's own groceries line was already /4. No `4.33` divisor is left in `index.html` (a test fails if one returns). Side effect by design: a $1,000 rent counts 52 x $250 = $13,000 over the 52-week Forecast.
- Where things show: the full Upcoming Bills table is on the **Forecast** page ("Next 30 days"); the Dashboard shows only an alert "N bill(s) due within 5 days".
- **numbers.js + numbers.test.js (16)** read-only helper (see section 1).
- Before/after check on his copy (v2-try.json, matched my prediction): weekly fixed 486.49 -> 516.73, FLEX 280 -> 290, groceries average 457.90, monthly costs 2,564.41 and VAULT target 20,000.00 unchanged, Forecast after week 1 3,470.28 -> 3,440.04, after week 52 22,230.60 -> 20,658.35.

## 4. Real bugs and lessons
- The `-0` typed into a settings box would have become negative zero (fixed in the checker).
- A Settings REPLACE containing backticks pasted incompletely broke the page (see section 1); the test suite caught it immediately and nothing was committed.
- `numbers.js` threw before its error handler existed (a missing/broken file printed a stack trace); fixed by making `figures` async; a test covers missing, broken and empty files.
- The old ÷13 and ÷52 weekly lines from an earlier step were left as dead code behind the new ÷12/÷48 lines; found by reading the diff before sending; a test now fails if they return.
- The "Upcoming Bills" hands-on instruction told him to look on the Dashboard; the table is on the Forecast page (Claude's mistake). Tests now read the real Forecast table and Dashboard alert.
- `pagerec` expectations had to change three times with the rules (4 weeks, then 4.33 restored, then rounding up to 11,000 and 10,000).

## 5. Decisions log (his answers)
- Settings: overtime = 150% (time and a half) stored as 1.5, night shift likewise (percent x100); VAULT months 0 to infinity; VAULT target rounds up to the next $1,000; VAULT card is Safe as soon as VAULT reaches the target.
- Car loan on v2: remove the boxes, card progress bar/target line and the Forecast column; v1 files stay as they are until switch-over.
- Expenses: add yearly and quarterly (Start Date required); quarterly counts /3 per month (explained: 4 payments a year); do NOT skip not-yet-started expenses in the VAULT target; weekly = x4.33 up, /4 down; for the weekly Forecast cost, quarterly /12 and yearly /48.
- Forecast hours (B4e): hours-per-week box (default 40, "for now it's just 40 hrs a week"), a switch for the alternating pattern, editable boxes for the two alternating weeks.
- Spec Kit: no Claude Code (free plan, no API billing); adapt the document discipline in chat only.

## 6. NEXT: B4e design (answered; two assumptions still to confirm)
- Settings > Work Schedule card gets: **Forecast hours per week** (key `forecastFixedHours`, default 40, 0 to 168, up to 2 decimals); a checkbox **Use the alternating pattern instead** (key `forecastHoursMode` = 'fixed' | 'alternating'); **Long week hours** (default 48) and **Short week hours** (default 36), 0 to 168 (new keys, suggest `forecastLongWeekHours`, `forecastShortWeekHours`); the existing **Alternating Sunday Start Date**. Names are his ("Long week hours", "Short week hours"). Same rules as the other boxes (checker module: all or nothing, named message).
- Alternating pattern = **1 week long, 1 week short** (the old code did 2 on / 2 off; that was wrong for him and is replaced). **Weeks run Sunday to Saturday.**
- The old week counting (`calc.isAlternatingSunday`) is replaced by calendar-date math (no time-of-day, no DST drift, correct for a Sunday start; the old code was one week off for a Sunday start). Suggested: a pure helper in `dates.js` (loaded everywhere) such as the Sunday that starts a week, with its own new test file (dates.test.js is 603 checks x 9 time zones, do not edit it).
- **ASSUMPTIONS TO CONFIRM FIRST (one numbered list):** (1) the work week containing the Alternating Sunday Start Date is the first LONG week, then short, long, short...; (2) the pay Friday pays the Sunday-to-Saturday week that contains the Friday one week before the pay date (that is how the old code picked the week: `payDate - 7 days`).
- Forecast row code lives in `Views.forecast.generate`: `hours` comes from `forecastFixedHours` or the alternating logic; `forecastHoursMode === 'alternating'` today.
- Suggested increments: (1) dates.js week helper + test file; (2) settingscheck boxes/mode + tests (checkbox is read in `Views.settings.save`); (3) Settings card + Forecast wiring + page test + mutation checks; hands-on with `numbers.js` (Forecast week 52 changes with the hours) and the Forecast page.

## 7. Open items
- B4e (above), then B5 (FORGE's ASSET reader: net-worth math, settings keys incl. the removed car/funds keys, `fundsSubAccounts`, together with its tests), then B6 (recopy the live file, reconcile VAULT against the real bank: old page $3,102.43 vs math $2,882.67 from Session 19, Electron upgrade once, set `FINANCIAL_DATA_PATH` in `shared\.env`, switch over, remove the legacy v1 code and old form paths, redo IMPORT FROM OLD APP).
- Audit items still open: negative net pay at zero hours (item 19; hours boxes now allow 0, check what the paycheck predictor does), paycheck code temporarily overwriting settings (20), IMPORT FROM OLD APP still throws (5), legacy `isAlternatingSunday` (replaced in B4e). Item 23 (old `anthropicApiKey`) is closed.
- Optional small items: the Groceries Average card refreshes only when leaving the page; Dashboard titles for renamed VAULT/FLEX/FUNDS stay fixed text; the Settings page redraws after account actions (unsaved typing is lost).
- Unchanged and not started: ATLAS 1.3a/1.3b/1.4/1.5, biceps rule bb167142, phone page, history analysis, photo scan/macros, scheduler/sub-agents/skills, reel extractor, STOCK/FLAME/CASE/PULSE/HEAL, the NEXUS legion, dashboard, voice, mobile app, Autonomous Build System; DRIVE prompt hardcodes the 2016 Civic; the Gemini fallback and model names are in `shared\.env` options (no work needed).

## 8. Test baseline at commit e80280f (his machine, 37 suites, all green)
datastore 58, session 75, dates 603 (9 time zones), bills 61, billsperiodic 29, billsmonthly 29, ledger 51, v2view 20, paycheckrec 33, settingscheck 72, ledger-add 34, ledger-correct 36, ledger-accounts 56, ledger-delete 19, migrate-report 22, migrate 56, main 101, renderer 54, pagev2 14, pagev2add 33, pagev2xfer 35, pagev2funds 14, pagev2extras 33, pagev2balances 30, pagev2accounts 17, pagev2dash 12, pagev2settings 45, pagev2settingsave 32, pagevaultstatus 38, pagev2carloan 13, pagev2expenses 51, pagev2expensecalc 26, pageweeklydiv 14, pagegroceries 43, pagerec 48, numbers 16, pagedates 175 (5 time zones). The datastore suite also prints two info lines (hostile reader "failed" 0 to 2 is expected: a clean failure).
New files this session: settingscheck.js(+test), billsperiodic.test.js, billsmonthly.test.js, numbers.js(+test), pagev2settingsave, pagevaultstatus, pagev2carloan, pagev2expensecalc, pageweeklydiv tests. Changed: index.html, bills.js, package.json and several older page tests (script lists, re-pointed static checks, new numbers).

## 9. How the next chat should start
1. Read this record and the project files. Clone the repo (HEAD should be e80280f or later), run the sandbox routine and jsdom setup in section 1, and confirm `npm test` is green there.
2. Ask him ONLY the two assumptions in section 6 (one numbered list). Then build B4e in the three increments, each tested and mutation-checked in the sandbox, each handed over as FIND/REPLACE in code blocks with the expected `git diff --stat`, and wait for his `npm test` output before the next step.
3. Keep every reply short with the plan position on top, put every REPLACE in a code block, and remind him to commit with single quotes and push after each green step.

# FORGE — Completion Record, Session 23
*(Financial Tracker: B4e finished (forecast hours), paycheck deductions cleanup, datastore flake watch; B5 ASSET now reads Financial Tracker v2 files (Python reader, monthly-cost helper, five ASSET tools, real-model check and a real-model fix); B6 questions answered; Joey's bank-connection question parked for the NEXT chat. Last commit pushed: 902d9d2 on main. Paste this into the Completion Record file.)*

## 0. Where things stand
- All of B4 is CLOSED. **B5 is CLOSED**: ASSET reads v2 files and was checked end to end with the real local model on a converted copy. Commit 902d9d2 (debt-summary fix + real-model script) is confirmed on GitHub main.
- **NEXT CHAT, in this order:** (1) answer Joey's bank-connection question (section 1; he asked for the answer in the NEW chat, so it was NOT answered in this one), (2) plan and run **B6** (switch-over), using his answers in section 7.
- The new Financial Tracker app still only ever runs on throwaway COPIES in `D:\Projects\Forge\data\ft-handson\` (gitignored). The OLD tracker stays his live app until B6, and **he said to leave the old one exactly as it is**. ASSET still reads the old live file (`D:\Projects\Financial Tracker\FinancialTracker\financial-tracker-data.json`) through its built-in default path, which keeps working because ASSET reads both formats.
- The throwaway converted copy `D:\Projects\Forge\data\ft-handson\converted-v2.json` is STALE (data up to 2026-10-29). Its numbers on 2026-11-28: VAULT $3,102.43, FLEX $1,328.07, FUNDS $3,012.38, FREEDOM $0.00, SAVOR $50.00, Car Loan $2,500.00 owed, BREX $1,640.00, net worth $6,532.88. His real car loan was paid off 2026-11-07 (not in that copy).
- ATLAS, CIPHER, NEXUS, DRIVE and the rest are unchanged since Sessions 15 to 17 (ATLAS 1.3a decision, the pending "leave biceps out" rule id bb167142, 1.3b, 1.4, 1.5, phone page, history analysis, and all later phases are STILL OPEN; see Sessions 15 to 17).

## 1. JOEY'S QUESTION FOR THE NEW CHAT (answer it FIRST, with web research)
His words: *"is it possible to actually connect my bank accounts to this app so it pulls live feed whenever i do sth? If there's a connector, a github repo that does that or sth"* and *"i want the answer in the new chat"*.
- **Do not answer from memory.** Use web search (current information) and read sources. Say what could not be confirmed.
- His institutions: **Chase** (VAULT checking, FREEDOM card), **SoFi** (FLEX checking, FUNDS savings), **Capital One** (SAVOR card). BREX is a loan to a friend (no bank).
- Things the answer must cover:
  - Candidate ways to check (names only, NOT confirmed facts): bank-data aggregators (Plaid, Teller, MX, Finicity/Mastercard, Akoya, SimpleFIN Bridge, GoCardless Bank Account Data), and open-source projects that already use them (for example Actual Budget, Firefly III and its importers). For every project, **check its LICENSE** before suggesting any code reuse (his accepted rule: MIT/Apache = copy with credit, keep a THIRD_PARTY_NOTICES file; GPL/AGPL would force FORGE's license because the repo is public; no license = ideas only).
  - Does each option actually support Chase, SoFi and Capital One for a personal individual (not a company), what it costs, and what access approval a personal developer needs.
  - Security and privacy against the founding principles (local-first, private by default; ASSET is permanently local-only): who sees his bank login, where access tokens would live (`.env` or the OS keychain, never in source), what leaves the laptop.
  - Architecture: the tracker is an offline Electron desktop app with no server, so real-time "push" (webhooks) is not possible without a small always-on service; realistic options are a "Sync now" button or a periodic pull. Explain what "whenever I do something" can and cannot mean.
  - How imported transactions would fit the v2 ledger: cash-flow sign (negative = out), integer cents, a stable bank transaction id for duplicate-proof imports, pending vs posted, transfers between his OWN accounts must become linked transfer pairs (never spending), card payments are transfers, and a reconciliation check of the computed balance against the bank's balance.
  - The simple alternative: importing CSV/OFX files that the banks let him download (no third party, fully local).
  - Where it belongs in the roadmap: **after** the B6 switch-over, never during it.
- After the research, ask him ONE numbered question list (which accounts, willing to pay, live vs daily sync, comfort with a third party seeing his transactions). **Build nothing until he decides.**

## 2. Standing rules (new or reconfirmed this session)
- Claude never edits or creates his files and never runs commands on his machine. Code arrives as **FIND / REPLACE blocks (Ctrl+H, regex OFF, each must say "1 of 1")** or whole new files, with exact PowerShell steps. **Every FIND and every REPLACE is in its OWN fenced code block** (an inline one cut off once and broke the page).
- **Every reply states the plan position AND lists the steps left, titles only** (his request this session).
- One small step per reply; questions in ONE numbered list (he answers with a matching list).
- Before `npm test` or any suite run, he runs `git diff --stat` and compares it with the expected size Claude states; if far off, stop and paste it.
- Commit messages use SINGLE quotes in PowerShell. Before every commit: `git status` (look for `.env` or odd files), then `git add -A`, commit, push. Do NOT commit if any suite says FAIL or the loop prints NOT GREEN. Real-model (L3) output is READ before its script is committed.
- **`npm test` stops at the FIRST failing suite** (the suites are chained with `&&`), so one failure hides the other 41. He once committed after such a run. Use the non-stopping loop for full checks (tracker, from `apps\financial-tracker`):

      cd "D:\Projects\Forge\apps\financial-tracker"
      $bad = 0
      Get-ChildItem -Filter "*.test.js" | Sort-Object Name | ForEach-Object {
        $line = node $_.Name 2>&1 | Select-String -Pattern " passed" | Select-Object -Last 1
        if (-not $line -or $line.Line -notmatch '^(\d+)/\1 passed') { "NOT GREEN: $($_.Name)  $($line.Line)"; $bad++ }
      }
      "suites not fully green: $bad"

  Expected: `suites not fully green: 0`. The Python whole-suite command from Session 16 still works (it accepts both "N/N passed" and "N passed, 0 failed, N total").
- Python tests are run from the REPO ROOT (`D:\Projects\Forge`) as `python -m agents.asset.test_asset_v2` etc. The newer ones ask git for old code (`git show <commit>:path`), so run them from the repo root with git on the PATH. `python -c ...` does not find `shared\.env`.
- Claude builds and tests every step first in its own sandbox clone (mocked tests only; no Ollama there), **mutation-checks new tests** (breaks the code on purpose, confirms the tests fail, names equivalent mutants), runs pyright (**0 errors, 0 warnings** target; his editor is Pylance), then hands over.
- **Sandbox hygiene (lessons this session):** (a) the routine before any pull is `cd /home/claude/forge && git checkout -q . && git clean -fdq -e node_modules apps shared agents && git pull -q`; a bare `git pull` was blocked once by Claude's own unpushed copies; (b) **mutation runs must be a script that ALWAYS restores the file** (`try/finally`), never shell commands: a shell error once left a broken file behind and the next command saved it as the "original"; (c) the sandbox tool shell is `/bin/sh`: no bash-only syntax such as `${1:0:50}`; (d) jsdom lives outside the repo and is symlinked as `apps/financial-tracker/node_modules`; (e) Python packages for the sandbox: `pip install --break-system-packages filelock chromadb ollama google-genai anthropic google-search-results python-dotenv pyright` (without filelock `shared.test_normalizers` fails there; green on his machine; chromadb/Ollama tests also differ there).
- Tests must be able to FAIL: several of Claude's own checks were found vacuous or wrong (arithmetic slips like $221.45 vs $223.45, an `or True`-style clause, dead code, a damage generator that replaced a list with a bool). Compute expected numbers independently first; read tests back before handing over.
- Where a real model blurred or invented something, make the TOOL TEXT unambiguous in Python, then re-run the real-model check (section 6).
- Cross-language rule: where Python re-implements tracker (JavaScript) math, the test RUNS the tracker's own JS on random data and demands identical results; a missing Node.js is a FAIL on purpose, never a silent skip.
- Old-format ("v1") behaviour is proven unchanged with an ORACLE: the test reads the previous version of a function from git history and runs it side by side with the new code on hundreds of random files.
- Windows line-ending warnings from git (`LF will be replaced by CRLF`) are harmless.

## 3. Commits this session (all on main)
| Commit | What |
|---|---|
| 64c0d90 | B4e step 1: `weekStart`, `weeksBetween`, `isLongWeek` in dates.js + dateweeks.test.js |
| 874172a | B4e step 2: settings checker handles forecast hours, long/short week hours, alternating switch |
| ecad1c0 | B4e step 3a: Forecast uses the new hours logic; 0 hours respected; net pay never negative |
| df7f558 | B4e step 3b: Work Schedule card on Settings |
| 967d525 | Paycheck screens no longer swap the saved deductions (audit item 20) |
| 912ddd5 | `shared/financial_v2.py` + test (Python reader of v2 files, cross-checked with ledger.js) |
| e44d148 | `shared/monthly_cost.py` + test (tracker monthly-cost rules, cross-checked with bills.js) |
| dcf5784 | ASSET: loader, account names, net worth, account settings read v2 files |
| ed356b3 | ASSET: spending summary and recent transactions read v2 files |
| 286164a | ASSET: savings rate and emergency fund use the tracker monthly-cost rules and the v2 FUNDS account |
| 902d9d2 | ASSET: explicit "WHAT YOU OWE RIGHT NOW" line (real-model fix) + `test_asset_v2_l3.py` |

## 4. What was built

### 4.1 B4e forecast hours (apps/financial-tracker/)
- `dates.js` gained pure calendar-date functions (no time of day, so no time-zone or daylight-saving drift): `weekStart(v)` (the Sunday on or before v), `weeksBetween(a, b)`, `isLongWeek(startDate, v)` (the Sunday-to-Saturday week containing the start date is LONG, then short, long...; the pattern continues backwards before the start; bad dates give null). `dateweeks.test.js`: 351 checks across 9 time zones.
- `settingscheck.js` has four new boxes: Forecast Hours per Week (`forecastFixedHours`), the alternating switch (`forecastHoursMode` = 'fixed' | 'alternating', must be a real true/false), Long Week Hours (`forecastLongWeekHours`), Short Week Hours (`forecastShortWeekHours`). Hours: blank is refused, 0 to 168, at most 2 decimals. Optional boxes (skipped when a page lacks them, strictly checked when present). Alternating on with no start date anywhere is refused. Arrays/objects typed into any box are refused (found by a junk test).
- `index.html`: defaults 40 / 'fixed' / 48 / 36; `App.calc.forecastSettings()` (bad values fall back to 40 / 48 / 36) and `App.calc.forecastHoursFor(payDate)` (alternating: the week containing payDate minus 7 days). The old `isAlternatingSunday` (which counted two long then two short weeks and was off by one week) is GONE. A saved 0 now means 0 hours (it used to be silently turned into 40). `predictNetPay` never returns a negative net (0 hours = 0 pay; audit item 19 closed).
- Settings > Work Schedule card: Forecast Hours per Week, a tick box "Use the alternating long / short week pattern instead", Long Week Hours, Short Week Hours, Alternating Sunday Start Date, one hint line. His hands-on check on a throwaway copy matched everything, including the first Forecast row (Fri Nov 27 pay = long week = 48 hours).
- Audit item 20 closed: `predictNetPay(hours, over)` now takes the typed deductions `{benefits, other, retirementPercent}` as an argument and returns `used`; the Predict box and the Add Paycheck window no longer overwrite and restore the saved settings (a failure half way used to leave them overwritten). Negative or silly overrides (negative, retirement over 100%) are ignored. The Add Paycheck live estimate is also never negative.

### 4.2 Datastore flake (watch item)
- On his machine one `datastore.test.js` run reported `realistic reader: failed 1` (a heavy stress test: about 150 saves a second while another program reads the file). He then ran the suite 10 times: 10/10 clean, and the whole 42-suite loop was green. The save code was NOT changed. **If it ever fails again, treat it as a real bug and add more save retries** (the atomic rename retries 6 times with growing pauses; Windows antivirus or indexing can briefly lock a file).

### 4.3 B5: ASSET reads Financial Tracker v2 files
- **`shared/financial_v2.py`** (pure, no file or network access): `is_v2`, `balances_cents`, `net_worth_cents`, `normalize_for_asset(data, as_of)`. Rules copied from ledger.js: money is whole cents; `amountCents` is cash flow (negative = out); bank/savings/receivable balance = opening + sum; credit_card/loan balance = AMOUNT OWED = opening − sum; an entry counts from its own date through the as-of day and only if on or after the account's openingDate; net worth counts cards and loans as minus; dates valid 1900 to 2200; whole-number floats like 5000.0 count as cents, true/12.5/text do not. Bad rows are ignored, never guessed; duplicate ids and unknown kinds are skipped WITH a warning; a `transactions`/`accounts` value that is not a list counts as empty (a bug the fuzz test found in the first draft). `NON_ACTIVITY_TYPES` = transfer, correction, migration_adjustment. Output shape for ASSET: `accounts {id: dollars}`, `accounts_meta [{id,name,kind,role,closed,balance}]`, `transactions [{id,accountId,date,description,amount (dollars, cash flow),type,future,transferId?,note?}]`, `net_worth`, `warnings`, plus settings/fixedExpenses/groceries/creditScores/paychecks passed through. Test: 31 checks including 400 random files x 6 dates compared with the real ledger.js.
- **`shared/monthly_cost.py`**: the tracker's rule for the monthly cost of fixed bills: monthly as is, weekly x4.33, biweekly x26/12, quarterly /3, yearly /12, unknown frequency 0; an expense whose end date is BEFORE today is skipped (ending today still counts); one not started yet still counts. Differences from the JavaScript on purpose, for junk only: true/false as an amount is 0, an end date written with a time of day is ignored. Test: 18 checks including 600 random lists x 4 dates against the real bills.js.
- **ASSET (`agents/asset/asset_tools.py`)**: `load_data()` = `_adapt(_read_raw())`: a v2 file is converted, an old file passes through untouched; a file claiming version 2 with a broken accounts list, or a version newer than 2, fails LOUDLY (RuntimeError). Account names come from the file, with where default accounts live added in brackets only when the name has no brackets (`BANK_DETAILS`: vault Chase Checking, flex SoFi Checking, funds SoFi Savings, cc Chase CC, cc2 Capital One CC, brex loan to friend), via `account_label`. `get_net_worth` and `get_account_settings` have v2 branches (closed account at $0 hidden, closed account with a balance shown, card in credit = asset, overdraft = liability, "(closed account)" marker; settings list every account with its kind, loans show "PAID OFF" or "Still owed" and the 0% interest fact ONLY for id car_loan, cards cc/cc2 show limit and a target range only if a target is set, other cards show balance only, FLEX floor, credit score targets, BREX paid-back percentage only for a receivable account; the car fund and car loan target lines do not exist for v2). A "DATA NOTES" block says out loud when the reader skipped entries.
- `get_spending_summary`: for v2 it skips transfers, balance corrections and migration adjustments and entries dated in the future, counts credit card purchases, and adds one explanatory line. `get_recent_transactions`: for v2 no future entries, labels `[transfer]`, `[balance correction]`, `[migration adjustment]`, an unknown account id says `UNKNOWN ACCOUNT (...)` (a local variable that shadowed the `account_label` helper was renamed `heading`).
- `get_savings_rate` and `get_emergency_fund_status`: both now use `monthly_cost.monthly_total(fixed_expenses, date.today())` for **old-format files too** (the old inline rule ignored biweekly, quarterly, yearly and finished bills; with only monthly and weekly bills the text is byte-identical). New `_avg_groceries` ignores non-number months (it used to crash). New `_funds_account` finds the open account with role "funds", else id "funds"; the emergency fund on a v2 file uses the WHOLE FUNDS balance (there is no savings/car split), and says so clearly if no open FUNDS account exists instead of showing $0.
- **`_debt_summary`** (real-model fix): one plain line in the net worth and account settings tools: `WHAT YOU OWE RIGHT NOW (credit cards and loans only): FREEDOM (Chase) $0.00; SAVOR (Capital One) $50.00; Car Loan $2,500.00 - total owed $2,550.00` (every open card and loan, zeros included, credits stated, paid-off closed loans left out). The empty `Target range: $0.00 - $0.00` line is no longer printed when no target is set.
- **`agents/asset/test_asset_v2_l3.py`**: real end-to-end script. Part 1 (no model) prints every tool text and cross-checks every balance and the net worth against ledger.js to the cent plus an independent spending count; Part 2 asks the real local model six questions. Defaults to the throwaway copy; `--no-model` skips part 2; a path argument reads another copy. Run: `python -m agents.asset.test_asset_v2_l3`.

## 5. Test baseline
- **Tracker (`apps\financial-tracker`), 42 suites, all green on his machine at 967d525:** datastore 58, session 75, dates 603 (9 time zones), dateweeks 351 (9 time zones), bills 61, billsperiodic 29, billsmonthly 29, ledger 51, v2view 20, paycheckrec 33, settingscheck 72, settingscheck-hours 94, ledger-add 34, ledger-correct 36, ledger-accounts 56, ledger-delete 19, migrate-report 22, migrate 56, main 101, renderer 54, pagev2 14, pagev2add 33, pagev2xfer 35, pagev2funds 14, pagev2extras 33, pagev2balances 30, pagev2accounts 17, pagev2dash 12, pagev2settings 45, pagev2settingsave 32, pagevaultstatus 38, pagev2carloan 13, pagev2expenses 51, pagev2expensecalc 26, pageweeklydiv 14, pageforecasthours 66, pageworkschedule 53, pagepaydeductions 42, pagegroceries 43, pagerec 48, numbers 16, pagedates 175 (5 time zones). (The datastore suite prints two info lines; "hostile reader failed 0 to 2" is a clean expected failure.)
- **New Python suites (his machine, all green):** `shared.test_financial_v2` 31, `shared.test_monthly_cost` 18, `agents.asset.test_asset_v2` 62, `agents.asset.test_asset_v2_activity` 33, `agents.asset.test_asset_v2_savings` 30; existing `agents.asset.test_asset` 25 and `test_asset_l4_l5` 12 unchanged. Real-model `agents.asset.test_asset_v2_l3`: 19/19 mechanical checks, answers READ.
- Everything else (ATLAS, CIPHER, NEXUS, DRIVE, shared, Gemini) is unchanged from Sessions 15 to 22.

## 6. Real bugs, findings and lessons
- Tracker: the old alternating-week code was one week off for a Sunday start and counted 2 on / 2 off (wrong for him); a forecast of 0 hours silently became 40; the paycheck screens temporarily overwrote real settings.
- Process: `npm test` hides everything after the first failure (see section 2); a sandbox mutation run contaminated the "original" (fixed by a restoring script); my first test drafts had wrong arithmetic and weak checks (caught by running, reading back and mutation checks).
- Fuzz tests found real bugs before delivery: the Python reader crashed on a non-list `transactions`; ASSET's grocery average crashed on a non-number month; the settings checker accepted `[1]` as the number 1.
- **Real-model check findings (local model, permanently local ASSET):** Q2 "How much do I owe on my credit cards?" first answered $50.00 on Freedom AND $50.00 on Savor although the tool text correctly said Freedom $0.00, Savor $50.00 (adjacent-number blur, the quirk flagged in Session 6). Fixed in Python with the debt summary line; the re-run answered correctly (Savor $50.00, Freedom $0.00). Still seen, not data errors: unrequested rhetoric such as "credit score improved by 27 points overall", "FUNDS is precisely the monthly estimate" (they differ by $0.06) with "your savings are being consumed", and "Fidelity" named as a source for the 20% guideline. **Open check for Joey:** does the newest minus the oldest credit score in his old tracker equal 27? (the credit score tool is unchanged). Every number the model quotes FROM A TOOL was right; its own conclusions should still be sanity-checked.
- ASSET after switch-over will show larger spending totals than today (credit card purchases now count) and different fixed-bill totals where biweekly/quarterly/yearly/ended bills exist: both are corrections.

## 7. Decisions log (Joey's answers)
**B4e (earlier this session):** right now he works 40-hour weeks every week; if he returns to the alternating pattern, the week containing the start date is the first LONG week, then short, and a Friday pay covers the Sunday-to-Saturday week containing the Friday one week earlier (both confirmed). Hands-on check: everything correct, no wording changes wanted.

**B5 questions (all answered "yes / sure / ok"):** (1) ASSET uses the tracker's account names, with the bank detail added only for the default accounts; (2) migration adjustments and manual balance corrections count in balances but are ignored in spending/income summaries; (3) emergency fund = the whole FUNDS balance with the tracker's monthly-cost rules (3- and 6-month targets unchanged); (4) car fund / car loan target lines are dropped on v2, a loan is described from its account (balance or "paid off"); (5) credit card purchases count as spending after switch-over (totals rise; accepted); (6) real-model check on the converted copy via a one-off script, `shared\.env` and the live file untouched.

**B6 questions (answered at the end of this session):**
1. **Car loan payoff:** "I'll deal with that later, but leave the old version as is." It was paid **from FUNDS** and was **exactly $2,500.00** (paid off 2026-11-07). So: do NOT update the old tracker. Proposed handling (confirm with him): after migration, record ONE transfer FUNDS → Car Loan of $2,500.00 dated 2026-11-07 in the NEW app, then close the Car Loan account at $0.
2. **Freeze day:** "I haven't used the old one in a while, so I'm gonna have to backtrack and input everything since the last time I input sth myself." **Consequence:** the old live file is STALE and he must catch up many entries. Because he is not using the old app, a "freeze window" is not needed. Proposed plan (confirm): migrate the current live file, then do the catch-up entries in the NEW app (amount-only entries, backdating works, no typed balances), then reconcile against the banks at the end. Ask him roughly how far back the last entry is and how many entries he expects, and whether he wants the catch-up done in the old or the new app (new is recommended).
3. **Bank balances:** "I can do that" (he can look up real balances for VAULT, FLEX, FUNDS and both cards on that day; needed especially for VAULT: old page $3,102.43 vs plain math $2,882.67 before the migration adjustment of $219.76).
4. **Launching:** he opens the old tracker **from the NEXUS dashboard** (it opens the app for him). For the new one he wants **a real Windows installer (double-click app)**. Consequences: build the installer; and the dashboard's launcher must be repointed to the new app at switch-over (the NEXUS dashboard itself is the old system's; in FORGE the dashboard is Phase 5).

## 8. B6 plan (proposed, confirm each point with him; one small step per reply)
1. Answer the bank-connection question (section 1) before B6 work.
2. **Rehearsal migration:** copy the live file (read-only, never edit it), `node migrate.js "<live copy>" --write "<new file>"`, read the report (derived openings, sign conventions, adjustments, wrong-way transfers). Remember: migration kept "wrong-way" card/loan transfers as the old page counted them and added labelled "Migration adjustment" entries so every account ends on the old page's number.
3. **Catch-up entries** in the new app on that file (his answer 2), including the car loan payoff transfer (answer 1).
4. **Reconcile against the real banks** (his answer 3): VAULT, FLEX, FUNDS, FREEDOM, SAVOR (and BREX is a loan to a friend, check by hand). Use "Update Balances" (v2: it records visible "Manual Balance Correction" entries dated today) only for genuine differences he understands.
5. **Hands-on pass of all 8 pages** on the final file; run the non-stopping suite loop.
6. **Electron upgrade, once** (`electron ^36.0.0` has advisories for features this offline app does not use; extract-zip is install-time) + hands-on check, then **the real installer:** `package.json` `build` currently has `"win": {"target": ["portable"], "icon": "icon.png"}` (a portable standalone file, NOT an installer) → change to an NSIS installer target; `appId` is `com.youss.financialtracker`, `productName` "Vault Financial Tracker"; the build `files` list ALREADY includes every script the page loads (main, preload, datastore, session, dates, bills, ledger, v2view, paycheckrec, settingscheck, index.html, vendor/**/*), keep it in sync if a new script is ever added; build command `npm run build` (`electron-builder --win --x64`). Decide where the data file lives for an installed app (the data path priority is: `--data-file` > `FINANCIAL_DATA_PATH` in `shared\.env` or a root `.env` > Windows system variable > `Documents\FinancialTracker\financial-tracker-data.json`; a missing file shows a "not found" screen and creates nothing).
7. **Switch-over:** add `FINANCIAL_DATA_PATH` to `D:\Projects\Forge\shared\.env` (ASSET then reads the new file; check with a one-off `python -m agents.asset.test_asset_v2_l3 "<path>"`), repoint the NEXUS dashboard launcher to the installed app, keep the old app and file untouched as a backup.
8. **Remove the old v1 code:** the hidden funds-split grid and old form paths in the tracker, ASSET's old-format branch (only after he confirms he no longer needs the old file), and fix or remove IMPORT FROM OLD APP (it still always throws because it reads the removed `conversations`; if fixed it would replace all data).
9. Optional polish (his call): Groceries Average card refreshes only when leaving the page; Dashboard titles for renamed VAULT/FLEX/FUNDS stay fixed text; the Settings page redraws after account actions (unsaved typing is lost).

## 9. Open items
- **Bank connection question** (section 1): answer in the NEW chat.
- B6 steps (section 8) and the proposed catch-up approach need his confirmation.
- Credit score "27 points" check (section 6).
- Audit items from Sessions 18 to 22: all fixed except the B6 ones (IMPORT FROM OLD APP; the unused legacy alternating math is already gone; paycheck/forecast items closed).
- Datastore flake watch (section 4.2).
- Not started and unchanged: ATLAS 1.3a decision (pause / small steps / patch route), biceps rule bb167142, ATLAS 1.3b/1.4/1.5, phone page, history analysis, photo scan/macros, scheduler/sub-agents/skills, reel extractor, STOCK/FLAME/CASE/PULSE/HEAL, the NEXUS legion, dashboard, voice, mobile app, Autonomous Build System; DRIVE's prompt hardcodes the 2016 Civic.

## 10. How the next chat should start
1. Read this record and the project files. Clone the repo (HEAD should be 902d9d2 or later), run the sandbox routine and jsdom setup from section 2, install the Python packages, and confirm the tracker loop and the Python suites are green there.
2. **Research and answer Joey's bank-connection question** (section 1) with current web sources, then ask him ONE numbered list of follow-up questions. Build nothing yet.
3. Then confirm the B6 plan with him (section 8: catch-up approach, installer, where the data file lives) and start with the rehearsal migration, one small step per reply.
4. Keep every reply short, with the plan position and the remaining step titles on top, every FIND/REPLACE in its own code block, `git diff --stat` expected sizes, single-quoted commit messages, and remind him to run the non-stopping loop before committing.

# FORGE — Completion Record, Session 24
*(Financial Tracker: bank-CSV rebuild of the five bank accounts — B6 steps 1 to 5. Bank-connection question answered, PhoneBox cloned. Last commit pushed: e031343 on main. Paste this into the Completion Record file.)*

## 0. Where things stand
- Side project continues: the Financial Tracker (Electron "Vault", apps/financial-tracker). ATLAS, CIPHER, NEXUS, ASSET, DRIVE and everything else are unchanged since Session 23 (ATLAS 1.3a decision, the pending "leave biceps out" rule, 1.3b, 1.4, 1.5, phone page, history analysis, Phases B to D are all still open; see Sessions 15 to 17).
- **B6 step 4 (the rebuild tool) is COMPLETE and committed. Step 5 (open the rebuilt file in the app) is DONE and all checks passed.** NEXT: step 6 (rename entries in the Ledger), then step 7 (Settings "Nicknames" card).
- The rebuilt file exists only as a throwaway: data\ft-handson\rebuilt-v2.json (+ rebuilt-v2.removed.json, the log of the 467 replaced old entries). The OLD tracker stays his live app until switch-over; he has not switched.
- Bank-connection question (asked at the start of this session) is ANSWERED: see section 3.

## 1. Privacy rules (new, from him: "please don't share my personal information")
- Names, payees, merchants and amounts must not be repeated in Claude's replies. All new tools print COUNTS and amounts only by default; descriptions appear only with an explicit --details/--unpaired option and he chooses what to paste.
- Real names/payees live only in his data files (data\ is gitignored) and in the bank CSVs, which are stored OUTSIDE the repo: D:\Projects\bank-csv\ (vault.csv, freedom.csv, flex.csv, funds.csv, savor.csv).
- Code and tests use made-up names only; static tests fail the build if real-looking names appear in the code.
- IMPORTANT, UNRESOLVED: the Forge GitHub repo is public and the Completion Record file lives inside it (Documents folder, tracked). Earlier records (Sessions 15 to 23) contain health and finance details. Claude advised: make the repo private (GitHub > repo > Settings > Danger Zone > Change visibility) or stop tracking that folder. He has not answered. Ask again at the start of the next chat.
- Claude offered to delete the detailed notes it saved in its own memory (names, payees, amounts) and keep only step progress; he has not answered.

## 2. Standing rules (new or reconfirmed this session)
- Claude never edits his files and never runs commands on his machine. Code arrives as whole new files, or FIND/REPLACE blocks (Ctrl+H, regex OFF, each must say "1 of 1"), each FIND and each REPLACE in its OWN code block, or "select all and paste" for a whole-file replacement. Exact PowerShell steps. One small step per reply. Questions in ONE numbered list.
- **Every message states the plan position and lists the remaining steps** until the Financial Tracker is done (his request).
- **Every green step ends with the full commit prompt**: cd "D:\Projects\Forge", git status (look for .csv or odd files; stop if any), git add -A, git commit -m '<single-quoted message>', git push (his request).
- Before running tests he runs git diff --stat and compares with the size Claude states.
- Claude builds and tests every step first in its own sandbox clone (mocked/synthetic data only), runs mutation checks (breaks the new code on purpose, confirms the tests fail, names equivalent mutants), then hands over. Sandbox routine before any pull: cd /home/claude/forge && git checkout -q . && git clean -fdq -e node_modules apps && git pull -q. The sandbox shell is /bin/sh (no bash-only syntax, no "time ( )"). Background jobs die when a command ends: run mutation batches in the foreground in slices under 250 seconds, and ALWAYS restore the file from a backup copy (copies kept in /tmp/keep) in a finally block.
- npm test stops at the FIRST failing suite (the suites are chained with &&). Use the non-stopping loop from Session 23 for full checks. All new test files below were added to the npm test chain.
- Console tables cut columns at the window edge: put the important column first (Amount first), as learned this session.
- Tests must be able to fail: several of Claude's own assertions were found vacuous or wrong (a helper called with arguments in the wrong order, a check matching the wrong variable, a word like "unlinked" tripping a static "no unlink" check) and were fixed.

## 3. Decisions log (his answers)
**Bank connection.** He wants it completely FREE, staying forever, no aggregator and no third party ("I wanna build it myself"). Research (web) showed the options: SimpleFIN Bridge (paid, small yearly fee), Teller (hosted service, free for individual developers, closed), Plaid (free trial plan with limits). None was chosen. DECISION: a semi-automatic "Sync now" later: one click opens each bank's download page, a second click imports the newest CSV from the Downloads folder. Fully automatic sync (a robot logging into the bank) was advised against; "future it's going to be automatic" is only a long-term wish. This is built AFTER the switch-over, never during it. Banks: Chase (VAULT checking, FREEDOM card), SoFi (FLEX checking, FUNDS savings), Capital One (SAVOR card). Imported rows should also keep the bank's category ("all of that"); the entry field `category` now exists for card rows.
**PhoneBox** (github.com/ersinkoc/phonebox, MIT, turns an old Android phone into a desk panel): cloned to D:\Projects\phonebox, separate from Forge. No setup run yet; read its quick start when he wants to use it.
**CSV approach.** He downloaded full-history CSVs from the day he registered at each bank and wants the tracker to MATCH its old entries against them, not retype. Account mapping confirmed: Chase checking = VAULT, Chase card = FREEDOM, SoFi checking = FLEX, SoFi savings = FUNDS, Capital One card = SAVOR. Payroll deposits import as ordinary deposits (he enters paycheck details by hand in the Paychecks page). Interest and bonus rows import as normal deposits. He owes $0 on both cards (posted balance as of the last row of each file; those two --owed values must be refreshed at the final rebuild).
**Import everything, from the very first bank row** (account start dates move back). His old entries were mostly the same transactions typed differently (dates early, lump sums, typos, plug entries), so: the BANK is the truth for the five bank accounts; rebuild them from the bank rows; every replaced old entry is saved in a log file (nothing lost); old live file and backups untouched.
**Cards:** rent and car insurance are FREEDOM card charges, paid by VAULT card payments (so old "Rent" entries in VAULT were really card payments). Some bills sometimes went on a card. The tracker's old handling double-counted these.
**Names:** payments to his parents differ, so NO automatic labels; he wants every entry's name editable in the Ledger, and a "Nicknames" place in Settings.
**Car Loan:** its history is hand-typed and stays as is. He confirmed TWO payments, both paid from VAULT by Zelle: one in late October and the final one in early November 2026, loan now $0. The late-October payment already existed on the loan as a manual correction (converted into a normal linked payment, balance unchanged); the early-November one is added. He closed the Car Loan account himself in the throwaway copy (not in any real file).
**BREX** (money lent to a friend, receivable): entries stay; entries with an exact opposite bank row within 3 days are linked; the rest stay alone.
**Step 5 hands-on (rebuilt-try.json): everything fine** (fast open, balances right, ledgers readable and not slow, card-payment delete bar works, Forecast/Paychecks/Groceries/Settings open, reopen same).
**Answers to the step 6/7 design (all yes):** rename by double-clicking the description in the Ledgers table (Enter saves, Escape cancels); only the description is editable (not date/amount); hovering a renamed description shows the original bank text; add a **Net Worth card on the Dashboard** (the app has NO net worth display today; Claude wrongly said it did); Settings > Nicknames = rows "when the bank text contains ___ show ___", applied when entries are rebuilt or imported, never overwriting a name he typed by hand.

## 4. What was built this session (apps/financial-tracker/, all pure/read-only except bankwrite)
Commits: 1ccddde bankcsv, bd9b2b5 bankmatch, 7a6702a bankopen, ec70415 bankclassify, f1f0418 bankbuild, 48e242c banklink, 499772a --unpaired, 78f653a bankloan, e031343 bankwrite. Counts are from his real runs.
- **bankcsv.js (63)**: reads the four bank layouts (Chase checking incl. its trailing comma, Chase card, SoFi checking/savings with Status column, Capital One with separate Debit/Credit columns). Common row: date, postDate, amountCents (negative = money out), description, category, type, balanceCents, status. Money in whole cents; strict dates; problems and non-posted rows are reported, never swallowed; running-balance chain check. CLI prints counts, date range and chain breaks only.
- **bankmatch.js (40)**: read-only report matching tracker entries to bank rows (same amount, window 3 days, posted date too, one-to-one, nearest first).
- **bankopen.js (37)**: true starting balance from the running-balance column; cards: opening owed = owed now + net cash flow of all rows (needs --owed freedom=<amount> --owed savor=<amount>; a credit is negative).
- **bankclassify.js (64)**: sorts tracker entries into plug (descriptions containing manual balance correction / void / starting balance / test, or type correction), matched within 3 or 4 to 10 days, lump sum (equals the sum of 2 to 6 same-sign bank rows within 10 days, only if exactly one combination fits), typo (swapped digits or 10 cents or less, one clear candidate), leftover. Used to LEARN; the final design removes all old entries of the five accounts.
- **bankbuild.js (59)**: loads the 5 CSVs (refuses problem/pending rows or a broken running balance), rebuilds the five accounts from bank rows (ids b-<account>-NNNNN oldest first; fields description (tidied: reference numbers, web ids, masks, trailing dates stripped), bankText (original), bankType, category, type transaction, source bank), sets each account's opening balance/date, detaches links from kept entries whose partner was replaced (adds a note), then PROVES: validate() clean, VAULT/FLEX/FUNDS balance equals the bank's balance at the end of EVERY day, both cards end at the amount he says he owes. Preview prints counts only. Flags: --owed name=amount (repeat), --loan-payment <loan>:<date>:<amount> (repeat), --link <account> (e.g. brex), --unpaired (lists transfer-looking rows with no partner), --write <new.json>.
- **banklink.js (44)**: links own-account transfers and card payments. A pair needs: both rows from the bank, BOTH rows' bank wording names the other account (hint rules per account), equal and opposite amounts, dates within 5 days, nearest date first, one-to-one; both halves get type transfer, a shared transferId (the smaller id) and linkedId each way. Ambiguous (identical same-day amounts) is counted.
- **bankloan.js (33)**: applyLoanPayments (finds the VAULT bank row within 3 days, converts an existing entry on the loan, else adds one with id lp-<loan>-<date>, source loan-payment) and linkExternal (links an account's entries to bank rows of exactly opposite amount within 3 days; corrections never linked).
- **bankwrite.js (26)**: writes the rebuilt file ONLY if the proof passed, ONLY as a new file ("wx" flag, never overwrites), plus <name>.removed.json holding every replaced old entry; refuses input path, non-.json, .removed.json names, missing folder, existing files; reads back and proves again; removes what it created on any failure.
- package.json "npm test" chain now includes bankcsv, bankmatch, bankopen, bankclassify, bankbuild, banklink, bankloan, bankwrite tests. Counts of all other suites unchanged from Session 23.

## 5. Real-data results (counts only)
- Rehearsal migration of the live-file copy: same result as Session 19 (only VAULT needed one labelled "Migration adjustment"); rehearsal-v2.json and live-copy copies live in data\ft-handson.
- Bank files: all five complete, 0 problem rows, running balances with 0 breaks (VAULT 584 rows from 2024-11, FREEDOM 1177, FLEX 176, FUNDS 79, SAVOR 114 from 2026-05).
- Rebuild proof: ALL OK. VAULT matches the bank on 288 of 288 days, FLEX 136 of 136, FUNDS 65 of 65, both cards end owing $0. 467 old entries replaced (all saved in the log). 363 transfers linked automatically (card payments, VAULT/FLEX, VAULT/FUNDS). 10 transfer-looking rows have no partner and are fine (account-verification micro deposits, a payment to an older card, payments from accounts not in the files, one payment waiting to post on the card file). 24 ambiguous pairings are identical same-day amounts (harmless). Both car-loan payments linked, Car Loan $0, BREX unchanged. rebuilt-v2.json: 7 accounts, 2149 entries, written and verified.
- The real write command (parameters in his shell history): node bankbuild.js <rehearsal-v2.json> D:\Projects\bank-csv --owed freedom=<amt> --owed savor=<amt> --loan-payment car_loan:<date>:<amt> (twice) --link brex --write <new file>.

## 6. NEXT (agreed order, one small step per reply)
Financial Tracker plan, remaining steps (the tracker is done after step 12):
6. Ledger: rename any entry (double-click description, Enter/Escape, original bank text kept, hover shows it, saved immediately through the ledger functions with tests).
7. Settings > Nicknames card (rows: bank text contains -> show as); make bankbuild apply nicknames; also add the Dashboard **Net Worth card** (assets minus cards and loans, same math as ledger.netWorthCents / ASSET).
8. Download FRESH CSVs (rows since the last file date), refresh the two --owed values to the current posted card balances, rebuild ONCE more (do this only after steps 6-7 so no hand renames are lost; a rebuild replaces the five accounts' entries), then reconcile each account against the real bank apps.
9. Hands-on pass of all 8 pages on the final file.
10. Electron upgrade (once) and a real Windows installer (package.json build target is "portable" today: switch to NSIS; keep the build "files" list in sync with every script the page loads; decide where the data file lives for an installed app).
11. Switch-over: set FINANCIAL_DATA_PATH in D:\Projects\Forge\shared\.env, check ASSET reads the new file (python -m agents.asset.test_asset_v2_l3 "<path>"), repoint the NEXUS dashboard launcher, keep the old app and file untouched as a backup.
12. Remove old v1 code (hidden funds-split grid, old form paths), ASSET's old-format branch (only after he confirms), and fix or remove "Import from old app".
THEN (new feature): incremental "Import bank file" / "Sync now": adds only NEW rows (fingerprint: account, date, amount, bank text, with a counter for identical rows), keeps hand renames, applies nicknames, links transfers with the same rules, shows a preview first, balance check against the bank's balance; stores category and bankText.

## 7. Open items
- Make the Forge repo private (or untrack the Documents folder): unanswered. Also unanswered: delete Claude's detailed personal notes from its memory?
- Optional: PhoneBox setup; Gemini free-tier limits check; Groceries Average card refresh; Dashboard titles for renamed VAULT/FLEX/FUNDS stay fixed text.
- Unchanged and not started: ATLAS 1.3a/1.3b/1.4/1.5 and the biceps rule, phone page, history analysis, photo scan/macros, scheduler/sub-agents/skills, reel extractor, STOCK/FLAME/CASE/PULSE/HEAL, the NEXUS legion, dashboard, voice, mobile app, Autonomous Build System.

## 8. How the next chat should start
1. Read this record and the project files. Clone the repo (HEAD should be e031343 or later), run the sandbox routine from section 2, install jsdom outside the repo and symlink it as apps/financial-tracker/node_modules, confirm the new suites pass there.
2. Ask him ONE thing first: repo private or untracked Documents folder (section 1). Then start step 6 (ledger rename): look at how index.html draws the Ledgers table and at ledger.js, add a pure ledger.renameTransaction with tests, then the page wiring with a jsdom page test, one small step per reply.
3. Every reply: plan position + remaining steps on top, privacy rules, every FIND and REPLACE in its own code block, expected git diff --stat, the full commit prompt at the end of each green step.