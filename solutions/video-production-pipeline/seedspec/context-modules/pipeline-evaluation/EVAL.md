# Video Production Pipeline Evaluation

Run each verification scenario offline against pluggable provider adapters:

1. **`deterministic-stage-cache`**: Execute a full approved run, then simulate a failure in Stage 5 and resume with identical inputs. Assert Stages 1–4 hit cache (`cached: true`) and provider call counts for audio/visual generation remain unchanged.
2. **`graceful-provider-fallbacks`**: Run with `voiceover-provider`, `generative-broll`, `transcription-engine`, and `publish-target` all omitted. Assert the run succeeds cleanly, emits fallback notices for each omitted provider, labels captions `script-estimated`, uses branded typography cards for generative scenes, and skips external publishing.
3. **`budget-hard-stop`**: Configure `max_run_usd: 5` with a storyboard whose metered visual generation costs `$8`. Assert the pipeline aborts with `BUDGET_EXCEEDED` **before** invoking the metered visual provider (provider call count equals `0`) and retains cached Stage 1/2 artifacts.
4. **`review-gate-enforcement`**: Enable `require_storyboard_approval: true` and `require_final_master_approval: true`. Assert the run halts at `awaiting_storyboard_approval` before any metered calls occur; after storyboard approval, assert it renders masters and halts at `awaiting_final_master_approval` without invoking `publish-target`; after final approval, assert publication executes once.
5. **`multi-aspect-and-caption-integrity`**: Request both `16:9` (`sidecar-srt`) and `9:16` (`both`) deliverables. Assert both masters match requested dimensions, frame rate, and target LUFS, caption cues are monotonic and wrapped within readability limits, and SRT/WebVTT outputs are syntactically valid.
6. **`rights-and-provenance-ledger`**:
   - Assert a completed run emits `provenance-manifest.json` with stage digests, asset attributions, `contains_synthetic_media` flag, reviewer sign-offs, and exact spend total.
   - Inject an input asset missing license/source attribution; assert mastering rejects it before export.
   - When optional `brand-qa-auditor` is enabled, verify a deliverable violating loudness or safe-zone bounds fails QA with timecoded findings.
