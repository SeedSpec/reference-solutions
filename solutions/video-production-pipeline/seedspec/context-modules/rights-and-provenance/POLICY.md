# Rights, Synthetic Media Disclosure, and Cost Policy

1. **Mandatory asset attribution**: Every visual and audio stem must carry an explicit `source_type` (`original`, `licensed-stock`, `synthetic-ai`, or `brand-motion-card`) and license/provider identifier. Unattributed stems fail pre-mastering validation.
2. **Synthetic media disclosure**: When any stem uses `synthetic-ai` voiceover or B-roll, `provenance-manifest.json` must record `contains_synthetic_media: true` along with the provider and scene IDs.
3. **Fail-closed budget control**: Metered provider adapters must report estimated cost before execution. Never exceed `budget-limits.max_run_usd`; stop before making the call rather than billing first and failing after.
4. **No silent publishing**: External publication requires an explicit approved reviewer record whenever `require_final_master_approval` is `true`.
