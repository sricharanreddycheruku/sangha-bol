# Improvement branch: judge readiness and reliability

This branch preserves the original voice-led SHG meeting flow. Changes focus on financial-record safety, offline resilience and reproducibility. This is an engineering change log and a validation plan, not a claim of newly measured accuracy.

## What changed

- New invitation links keep the shared secret in a URL fragment; API reads send it in an authorization header. Older query links still work for compatibility. Treat all invitations as private, because the token grants read/write access.
- The service worker excludes APIs and health probes, waits for successful cache writes, handles server failures, supports offline byte-range playback of cached voice clips and includes lazy screen chunks from the production build manifest.
- Conflicting local books are saved as downloadable recovery copies before adopting server books. A stale connection or a changed ledger head cannot replace the current books.
- Ledger appends compare the persisted previous hash. Restoring or replacing a group detaches its previous sync connection in the same transaction.
- The sync server refuses to replace corrupt/unreadable records and reserves group capacity safely for concurrent requests. Newly created sync files use restrictive permissions on platforms that support them.

- Receipt lookup detects short-code collisions and validates correction chains before reporting a replacement. The scripted demo swaps and restores books atomically, with sync paused while sample books are active. Speech and AI callbacks are scoped to the active screen and ledger state.

- A shared meeting-event validator protects browser writes, imports and server sync against duplicate payments, cross-member corrections, events outside an open meeting, repeated starts, and payments after lock. Hash-valid but incoherent historical imports are rejected; retain the original file for manual reconciliation.

- Joining or restoring books is a compare-and-swap operation that atomically installs the ledger, session and connection, preserves a recovery copy, and fails when the local books changed while an import or invite was pending. Sync activation also checks that the original upload still matches the device. Existing sample books are no longer replaced by a screen query.

- All book-verification views now include event semantics. Local writes, language changes and cursor updates guard the actual group and demo context, even when two groups have empty ledgers. Closing a meeting clears its cursor in the same transaction. Loan reports use the ledger's minimum instalment and applied principal rules.

- Automatic URL speech, error injection and demo playback are restricted to unused sample books, never an existing or joined ledger. Startup failures show a recoverable error instead of a blank screen. Replacing a configured group preserves its previous books in recovery storage.

- Browser imports, local confirmation and the sync server share one schema for whole-rupee amounts, rates, loan terms and optional financial metadata. The maximum single money field is ₹1 billion; amounts outside that range or fractional rupees are rejected, not rounded. Reserved object-property member IDs are rejected; replay uses prototype-free dictionaries and indexed meeting lookup. Older fractional or out-of-range backups need manual reconciliation rather than silent rounding.

- Sync invitations are hidden by default and explicitly described as read/write credentials. Disconnecting a device checks the currently stored connection, not a stale tab. Recovery copies can be downloaded or individually deleted after explicit confirmation; no automatic deletion or server-side revocation is implied. Resetting the sample group also preserves the previous books.

- Meeting closure now distinguishes unmarked attendance, missing payments, explicit zero payments and absences. Incomplete books require an additional voice/tap acknowledgment tied to the current ledger head; the secretary can jump back to review the missing members. Minutes and CSV identify gaps, and bank cash is described as a planned deposit/withdrawal rather than a bank transfer the app has not verified.

- Recognition capability discovery retries after network recovery and does not permanently disable voice on recorder-only browsers. Cancelled recordings abort the local transcription request and snapshot recognition vocabulary before async conversion; cancellation cannot undo an upload that has already reached the server.

- Loan receipt codes are now verifiable alongside payment codes, including deferred requests, and matching codes no longer imply that the full books passed verification. Reports distinguish an in-progress check from invalid records and prevent sharing before the current snapshot has been checked.

- Nonconflicting offline sync merges preserve the originally issued payment or loan receipt code. A rebased event carries its original chain position and hash, and both browser and server recompute that proof against the unchanged payload. A receipt remains a short lookup code, not a digital signature or proof of bank settlement.

- Production builds now stamp the service worker from the actual generated HTML and asset/voice manifests. A deployment mismatch fails installation rather than mixing versions; one previous cache supports already-open tabs, and navigation cannot overwrite a complete offline shell with an uncached new bundle.

- Both API surfaces now reject browser cross-origin requests, cap concurrent requests and total requests per minute, and ignore spoofable forwarding headers unless a trusted proxy is explicitly configured. The AI proxy rejects non-object JSON and malformed base64, and aborts upstream work when a client disconnects. Docker Compose now forwards the optional Gemini key as well. These guards limit resource usage; they do not authenticate users or enforce a billing budget. Use `TRUST_PROXY=1` only behind a proxy that overwrites/appends the real client IP and blocks direct access; `AI_GLOBAL_PER_MINUTE` and `AI_MAX_CONCURRENT` tune the default limits.

- Sync verifies the complete local snapshot when any field changes, not only its stored head. A damaged local copy is never uploaded; a valid remote copy can repair it atomically while retaining the damaged copy for investigation. Adoption compares the full expected books and updates the resume cursor. Network failures use bounded backoff, blocked books/access are distinguished from offline status, and engine shutdown cancels in-flight network work. Incomplete service-worker install caches do not displace the last complete fallback build.

## Reproduce locally (no GitHub Actions required)

Use Node 22, from the repository root. The dependency-free core smoke suite can be run before installing packages:

```sh
npm run test:core
```

It exercises shared validation and real local HTTP sync without API keys or GitHub Actions. The complete frontend and integration suite still needs dependencies:


```sh
npm ci
npm run check
docker compose up --build
```

Open http://localhost:8080. For an actual phone, use HTTPS; the ledger hash and microphone need a secure context.

### Browser smoke tests (Windows, macOS, Linux)

After `npm run check`, install a local browser-test dependency and Chromium:

```sh
npm install --no-save --package-lock=false playwright
npx playwright install chromium
npm run test:e2e
```

These tests run locally without GitHub Actions or API keys, exercise the scripted meeting and two-device sync, and save screenshots to the system temp directory unless `OUT` is set. The demo test also checks the actual IndexedDB close entry and restoration of the original books. Existing `PLAYWRIGHT_CORE` and `CHROME` overrides still work.

### Acceptance checklist

- [ ] Run `npm run check` and record the actual test count and build outcome.
- [ ] Run the scripted sample from `/?play&lang=en` and confirm the close, minutes and receipt screens work.
- [ ] Visit the production build once online, wait until the service worker is active, then go offline. Open Reports, About and Speech Test for the first time and confirm the screens load; try a recorded prompt and keypad input.
- [ ] With two isolated browser profiles, enable sync on one and open its invite on the other. Verify the token disappears from the address bar and is absent from API query strings.
- [ ] While both devices are disconnected, enter conflicting amounts for the same member. Reconnect, verify the accepted ledger and download the recovery copy on the device whose changes diverged. Do not re-enter money without comparing the two books.
- [ ] Restore a different backup while sync is enabled and confirm the old group never overwrites it.
- [ ] Check real spoken Telugu, Hindi and English on the intended phones. Separate real-speaker results from typed and synthetic-audio benchmarks.

Isolated Node checks executed against matching Git blob hashes: earlier 24 meeting-rule/schema/HTTP checks and 9 receipt checks passed. At commit 485120a, all 12 committed dependency-free financial, HTTP guard and worker-build smoke tests passed (overlapping coverage). The full Vitest suite, production build and browser/device checks have not been executed by the branch author in a full checkout. Report actual results only after running them.

## Remaining boundaries

Sync is optional but not end-to-end encrypted; use HTTPS and restrict access to the server volume. Existing query-token compatibility can expose old links in access logs; regenerate links on the updated client. There is no per-member authentication; group invite rotation revokes the old shared token, and recovery copies contain sensitive local financial data. Real SHG field use and deployment links remain unverified. These are limitations, not completed features.

### Confirmation and sync safety

- Loan readback now captures member, amount, term, rate, purpose, meeting and ledger head; the queued save checks the captured head again and rejects an ineligible disbursement. Changing a quoted interest rate requires a new confirmation. Cross-tab reloads use the same serial queue as writes.
- Isolated validation at c898300: 15 client receipt/merge/verifier/export tests passed against exact source blobs, and strict TypeScript checking of the ledger, chain, sync planner and receipt modules passed. This is not a full app build or browser test.

- Payment and close confirmation now bind to the current chain head; payment amounts are captured during readback. Keypad zero is explicit rather than treated as an untouched due amount. New disbursements require a recorded payment for that member (zero is valid); payment edits after a new loan is disbursed are blocked to protect its accounting basis. Historical books are not rewritten. Local app state is published after durable writes.

- Meetings started by the updated app include a versioned financial policy. Local append, backup import, sync planning and server acceptance independently enforce eligibility, payment corrections, disbursement and closing totals against the actual replayed entries. Legacy meetings without the policy marker remain compatible. The marker is not user authentication and cannot prevent an authorized writer from choosing a legacy meeting format.

- Financial voice approvals use an explicit multilingual phrase allowlist rather than fuzzy command matching. Disagreeing recognition alternatives require selection, and AI output cannot authorize approval. Loan interpretation checks conflicts in member, amount, duration, rate and purpose. AI roll-call suggestions are bound to the ledger head and can be approved by voice or tap. AI rescue receives evidence from the same first transcript it was asked to parse; model-invented loan purposes and contradictory attendance are rejected.
- At 8bf8986, all 17 committed dependency-free tests passed locally on byte-identical source copies (10 Git blob hashes checked); full frontend build and browser tests remain unverified.

- Group attendance instructions, named attendance and undo now use a single IndexedDB transaction for all changed member entries and any associated next cursor. Stale ledger snapshots are rejected before saving. Voice provenance is retained on the whole batch; the UI updates only after durable commit. Added fake-indexeddb regression coverage (requires the full test dependencies).
- At 63c1f67, all 19 dependency-free smoke tests passed on source copies verified against the committed blob hashes. AI/React and IndexedDB regression tests are still unrun in this environment.

- Attendance review now renders ambiguous transcript choices in both individual and summary modes, retains disagreement when an alternative cannot be parsed, and blocks competing attendance writes while a batch saves. Failed writes no longer leave a success readback queued. Browser speech retains single-segment alternative transcripts from earlier pauses and guards duplicate/failed stop calls. Added speech regression cases; browser execution still requires local dependencies.

- New meetings use financial policy 2: a signed net bank settlement count may be entered, zero is distinct from no count, differences require a reason and a second explicit confirmation, and the close entry records matched/difference/not_counted. Shared validation recomputes the difference; minutes show recorded status, without changing the LokOS-style member CSV. This is a secretary-reported count, not bank transaction verification. Policy 2 also prevents attendance edits after that member's payment; policy 1 and legacy history remain readable.

- At df865c7, 21 dependency-free tests passed against matching source blobs. Group invite rotation now uses a 256-bit replacement token persisted before contacting the server, serialized with group writes, with idempotent recovery after lost responses. Old tokens cannot read/write after rotation; other devices must rejoin. Anyone holding the shared write token can rotate it, so this is not owner-only authentication. Local books are not modified by rotation; a pending rotation pauses sync. Added HTTP and IndexedDB regression cases. Cash entry no longer silently strips invalid punctuation, and attendance controls explain when a payment locks attendance.

- At 231d1ed, 22 dependency-free tests passed, including actual HTTP credential rotation/retry/race checks. Cloud speech and AI services now default off and require explicit device-local consent in setup or Settings. Revocation aborts pending provider requests, clears cached speech and keyterms, and stops current playback/listening. Browser speech can independently use its own online services; the UI states that and offers typed/keypad entry. Sync consent is separate. Existing cloud users must opt in again. Added pure consent and provider regression tests.

- Optional encrypted backups use Web Crypto AES-256-GCM with a new 96-bit IV and 128-bit salt per file, PBKDF2-HMAC-SHA256 (600,000 iterations), a versioned authenticated format, and strict bounded parsing before key derivation. Passphrases are never persisted or uploaded; losing them loses access to that file. Restore verifies the decrypted ledger before replacing anything, and plain JSON compatibility is retained. Recovery copies and server sync are not encrypted by this feature. References: https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html and https://developer.mozilla.org/en-US/docs/Web/API/AesGcmParams. Added dependency-free roundtrip/tamper/limit tests.

### Incremental sync protocol
Verified clients negotiate delta v1; matching prefixes download only new entries, and a behind server can accept a bounded, authenticated PATCH containing only the suffix. All assembled ledgers undergo the existing full hash, receipt and financial validation before storage. Stale concurrent appends return 409; divergent histories use the existing full-history merge/recovery path. Old clients and older servers retain full GET/PUT compatibility. No storage cap is bypassed by append requests.

### Explainable cash discrepancy review

The close screen now offers bounded exact arithmetic hypotheses from effective payment/loan entries and opening balances. It prioritizes due amounts, missing entries and digit mistakes, then searches two distinct fields with complementary deltas. Up to eight explanations are shown; they are not probabilities, allegations or automatic corrections. Review can jump to an eligible member's payment, with loan-locked payments left for manual reconciliation. Local voice reads the first explanation. The isolated five-case Node smoke suite checks exactness, signed disbursement, missing payments, duplicate field prevention, malformed input and bounded results. Browser integration remains unrun. Also repaired the two browser-test server fixtures to include the new sync-delta dependency.

### Closed-meeting financial evidence
The verified reports UI now includes a bank-discussion evidence report based only on the ledger prefix ending at the latest close. Balances and repayment statistics use that same prefix. Shows marked attendance, payment record completeness, capped principal against due, cash-count/match coverage, sum of absolute discrepancies and recorded monetary flows; zero denominators show N/A. Export/print includes the full closed head, entry count and legacy setup coverage warning; sample data is identified. No invented credit score, calendar-based missing meetings or bank approval. Added pure smoke and full-suite integration cases. Updated privacy text to distinguish opt-in cloud processing, browser services, link revocation and WhatsApp link disclosure.

- Optional group loan vote: a secretary-entered tally of support, oppose and abstain must account for every currently marked present member; when enabled the recorded simple-majority rule requires more than half of present members supporting disbursement. A refusal/defer may retain a failed tally. The immutable readback and ledger validation include the tally, and changing it invalidates confirmation. No voter identities, biometrics or universal SHG policy claims; the feature is optional and legacy records remain valid. Added shared/server and confirmation regression cases.
- At c01feed, 4 evidence smoke tests and 5 cash-review smoke tests passed locally against byte-identical committed files. Full React integration and browser tests remain unrun.

- Loan vote sync conflict detection now treats any concurrent attendance edit in the same meeting as a conflict, even if total headcount is unchanged; the existing recovery mechanism preserves local books. Vote summaries identify the recorded decision in minutes and loan receipt checks. Resolving ambiguous loan speech by explicitly selecting a transcript works without allowing a direct save while alternatives are unresolved. Cash discrepancy totals use exact BigInt accumulation and a decimal string in reports, rather than silently rounding large aggregate values. At 2f535f2, 39/39 Node smoke tests passed against 18 source/test blobs matching GitHub; full frontend build and device testing remain pending.

- Added a read-only savings settlement preview, deliberately separate from accounting writes. Requires verified closed books, zero outstanding member loans, and a user-entered independently checked distributable cash amount after external liabilities/reserves. Uses BigInt largest-remainder allocation with stable member-ID tie-breaks; whole rupees sum exactly to the input pool even in surplus or shortfall. No assumed bank balance, actual payout, universal sharing policy or credit decision. Input confirmation is invalidated on ledger-head changes; print/share is explicit and includes the source head. Added five dependency-free regression cases. At 7c90ce9, 41/41 Node smoke tests passed and 19 local test/source blobs matched the committed tree.

- Closing cash counts now accept explicit multilingual direction-and-amount commands through the same speech/typed handler. All alternatives must agree or be explicitly selected. The amount is only staged and read back; an independent confirmation still locks the meeting. No AI inference is used for closing counts. The sample script demonstrates a synthetic counted withdrawal and only shows a green completion bar after a persisted, verified close; unsuccessful playback remains visibly incomplete and can restore the original books. Fixed home-only sample seeding to return before creating a meeting. Added cash command, parser and browser regression cases. At 64d8a77, 46/46 dependency-free Node tests passed on 21 matching source/test blobs; browser checks remain unrun.

- Added member-level statement generation from effective ledger events. It shows opening and closing savings/loan balances, each effective payment and loan disbursement, recorded versus actually applied principal, running balances, correction markers, receipt codes and source event hashes. The pure builder refuses export unless its reconstructed closing balances exactly match the app replay; CSV/share are disabled for unverified books or any open meeting. CSV fields use the existing spreadsheet-formula-safe cell encoder. Share text warns that member financial data is private. Added Node smoke and Vitest cases for corrections, capped principal, loans, open meetings and replay mismatch. Updated the judge path and corrected the Reports navigation instructions.

- Member statement review tightened: share text now includes both running balances and loan disbursement terms, and the CSV includes source event hashes. The browser first-visit test now opens a seeded closed passbook, checks the statement/source head, and verifies the separate CSV download is available only after book verification. Updated judge instructions and README navigation to match the actual Home → Reports entry point.

- Final review found and fixed a missing localized clipboard-status key in the member statement. The standard `npm run check` command now runs the dependency-free core smoke suite before Vitest and the production build, so pure accounting/security regressions are not silently skipped. README now documents the member statement, evidence report and read-only settlement preview.

- Member statement exports now carry an explicit `data_class` field and `_SAMPLE_` filename marker for the built-in synthetic group; the screen and share text also repeat the sample warning. Empty histories show a clear opening-balances-only state rather than a blank table. Browser coverage asserts that a sample passbook is labelled and the CSV filename is visibly synthetic.

- Static server hardening: URL path decoding and containment now use `path.resolve` + `path.relative`, reject both slash and backslash traversal (including encoded forms) and reject null bytes. Static assets and `/healthz` now accept only GET/HEAD; sync/API routes retain their own explicit methods. Added path-resolution smoke tests and server method tests. No CI/workflow changes.

- Member statement CSV now includes the purpose for each loan disbursement. Browser coverage reads the actual downloaded sample CSV and checks the `SAMPLE DATA — NOT REAL` marker and event-hash column, rather than only checking the filename.

- Deployment dependency review caught that the new `static-path.mjs` module also needs to be copied into the production Docker runtime image and both temporary E2E server directories. Updated Dockerfile and first-visit/two-device browser harnesses; without this, the server would fail to start in the container and E2E tests. README layout now lists the helper.

- Correction audit trace is explicit in member statements: a corrected effective payment now carries the superseded entry ID, original event hash and original receipt code in CSV, plus the original receipt code in the screen/share text. The builder refuses a correction reference that cannot be resolved to the same member's prior turn. Regression coverage asserts the old entry is traceable without double-counting its amounts.

- Member statement correction references are now checked for an earlier entry in the same meeting and for the same member before a corrected line is included. Orphan, forward and cross-meeting references fail closed, even before the separate chain-status export gate. Added three malformed-correction cases.

- Loan disbursement rows in member statements now include the monthly interest rate only when it was explicitly stored on that loan entry; legacy entries clearly say the rate was not stored rather than guessing from today's group settings. CSV carries the stored rate as a numeric fraction.

- Member statements now include a secretary-recorded group vote tally on loan disbursement rows when present, including all four counts and the rule. Invalid or non-majority tallies are refused by the statement builder. The display explicitly says individual voters are not authenticated; CSV has separate count columns. Legacy loans without a vote remain valid.

- Added a group-level meeting cashbook CSV to the verified financial evidence report. It exports each closed meeting's attendance counts, savings/principal/interest/fines/loan totals, expected net cash, self-reported counted net cash, reconciliation status/difference/note, entry count, start hash and close hash. It refuses open meetings, missing start/close links, invalid totals or inconsistent reconciliation arithmetic; uncounted cash remains explicitly `not_counted`. Sample exports carry a `SAMPLE DATA — NOT REAL` data-class row and `_SAMPLE_` filename. Added pure regression tests and a browser test that reads the actual downloaded CSV.

- Added an explicit privacy warning immediately beside the cashbook export; the CSV includes group-level financial figures and cash-count notes, so it should only be shared with authorized recipients.

- Added a descriptive five-practice SHG evidence panel: periodic meetings (observed date gaps only; no assumed cadence), periodic savings (recorded payment coverage), internal lending (disbursements/outstanding), repayment (due/collected/missed instalments), and bookkeeping (chain/setup check, attendance marks, cash-count coverage). Linked the official RBI Financial Literacy for Self Help Groups booklet (2018). Explicitly flags that the current single savings field does not separately classify voluntary savings; this is a known accounting limitation, not silently inferred. No score or bank-eligibility claim. Added evidence summary fields and regression coverage for interval and missed-instalment metrics.

- Unified the five-practice evidence panel and print/share export through shared localized rows. All three languages now retain the observed cadence, voluntary-savings limitation, internal lending, missed instalments, bookkeeping coverage, no-score disclaimer and RBI source link in exported text. Added regression cases for irregular/same-day gaps, open or denied loans, malformed percentages, and export parity. Eight dependency-free evidence smoke cases and 36 isolated localized checks passed in a JavaScript harness using the fetched source (not the Node/Vitest runner); production build and browser tests remain unrun.

- Public competitor review (2026-11-29): [Udhaar Vaani](https://github.com/Ak759-wq/udhaar-vaani) documents spoken balances and local Whisper, [Bol-Khata](https://github.com/sahilgupta145sg-coder/bol-khata) documents spoken summaries and a public demo, [Pakka](https://github.com/p4rthh/pakka) documents seeded demo calls, and [Kirana Voice Ledger](https://github.com/francisreubenr-rvu/kirana-ledger) documents a no-key browser demo. These are README claims, not independently run or confirmed shortlisted submissions. In response, added a user-initiated group financial read-back in Reports using the same verified closed prefix as the evidence panel. It reads aggregate totals only, marks samples and repeats the non-credit-score limitation. Strictly selects an on-device voice in the chosen language; no cloud fallback, member names, notes, automatic playback or ledger writes. Added stop, timeout and unmount cancellation, localized failure states, and tests. The live speech/browser and full build still need local verification.

- Direct competitor [Bachat Bol](https://github.com/Akshat-2011/bachat-bol) documents a public demo, voice passbooks, correction logging and reconciliation. Its README describes one demo group and device; no independent runtime ranking was performed. Sangha Bol now offers private on-device read-back of verified member closing balances in addition to group aggregates. Fixed a real cashbook filename bug (sanitization previously removed the .csv extension). Sample/draft/unverified labels precede amounts in localized minutes and receipt messages, and machine-readable flags preserve provenance without altering the LokOS CSV schema. Member receipt sharing and statement printing require verified closed records. Added regressions for status labels, WhatsApp truncation and CSV provenance; full Node/Vitest/browser execution remains outstanding.

- Competitive voice reliability: Home and Records now classify STT alternatives independently rather than joining contradictory hypotheses into one sentence. A member mismatch displays a choice instead of selecting someone else's balance; conflicting start/share intents ask for repetition and do not act. Added pure routing tests, parser integration tests and a browser assertion for the spoken evidence control. 11 isolated routing assertions passed; Node/Vitest/browser runners not executed.

- Extended speech-hypothesis protection to ledger mutations: identical monetary readings with different member names, an absent versus present target, or payment versus non-payment now require explicit transcript selection; named roll-call alternatives that disagree on member/status also require selection before writes. Conflicting choices pause hands-free mode. Added parser integration regressions plus dependency-free semantic target tests (16 isolated routing assertions passed; full suite not run).

- Loan workflow: competing control words now require explicit transcript selection, including defer versus approve and close versus continue. AI-generated control words cannot drive the workflow. Switching an identified borrower clears unstated terms and previous vote state; an unnamed request can still be assigned to its intended borrower. A named different borrower during amount entry is rejected. Fixed the core test runner's nonexistent member-statement path and reordered the judge path so verified evidence is demonstrated before deliberate tampering. 59 isolated confirmation/borrower assertions passed; full Node/Vitest/build and browser tests not executed.

- Speech reliability: fixed unreachable loud-room warning by separating measured noise from the capped speech trigger. A lower-quartile calibration reduces immediate-speech contamination; this is a heuristic, not source separation. Unexpected mic-track termination and browser stop timeouts now release recognition and report failure; a partial finalized prefix with unfinished trailing speech is rejected. Recognition hypotheses are trimmed and deduplicated. Added 11 isolated signal/transcript assertions and mock recognizer integration cases; no real mic or browser runner executed.

- Audio ownership: stopping speech now cancels pending TTS requests as well as active audio, invalidates late playback, clears its timeout, revokes its object URL and detaches event handlers. Mic start and explicit Stop use the same cancellation path. Stalled audio is released before fallback. Added cancellation regression checks (19 isolated assertions passed, using a mock AbortController for the new ownership tests; browser and Node integration tests not executed).

- Private member balances: lookup no longer automatically sends personal balances through general TTS; an explicit tap uses only a matching on-device voice, with a separate nonfinal label. Financial readback stops on content changes, and principal due and collected are spoken separately in all languages. Browser verification remains outstanding.

- Offline/deployment: shared single-byte range validation for online HTTP and cached voice clips; correct 206/416, suffix and open ranges, explicit Content-Length and MIME for modules. Runtime cache writes reject redirected, private, no-store and query-bearing responses; navigation never replaces the installed shell. Added 15 isolated range assertions and server integration tests. Module worker registration and version hashing updated with this change; full build and offline browser checks remain unverified.

- Deployment readiness: /readyz rejects missing or mixed build manifests, missing lazy assets (including the worker module) and traversal paths. Docker uses readiness instead of process liveness; the worker bypasses the probe. Unknown API paths no longer return the app shell. Added deployment instructions (HTTPS and persistent single-instance storage) and 12 isolated readiness assertions; container/server integration execution remains unverified.

- Reproducibility follow-up: both isolated browser server fixtures now copy the shared range module, preventing a missing-module startup failure. The first-visit test now waits for an active service worker, disconnects the browser, reloads the verified report, exports the same cashbook and asserts API/health paths are absent from CacheStorage. Worker runtime excludes query-bearing assets, validates build-manifest paths and restricts optional audio manifests to supported language/clip paths. Browser test is implemented, not executed here.

- Financial sharing safeguards: voice and tap requests now show a meeting-specific review before external CSV sharing; only verified closed meetings can be shared. Approval expires on ledger, group or meeting selection changes. Records and Reports verify the exact current snapshot rather than trusting a prior chain check. Member receipt sharing never truncates the verification code: oversized receipts use full-text sharing/clipboard. Added 12 isolated snapshot and exact-link assertions plus a receipt integration regression; full browser/build execution remains outstanding.

- Sync safety: enabling or recreating a remote group now requires matching server acknowledgment, not merely HTTP 200. Server writes include setup digests; the client checks count, head and setup and rejects inconsistent join/remote snapshots. Exact invite parsing rejects arbitrary suffixes, duplicate join parameters and embedded credentials. 13 isolated protocol assertions passed; native URL parsing cases and integrated sync/browser tests remain unexecuted.

- Privacy-preserving minutes: after close, Reports offers aggregate-only sharing by default, including coverage and reconciliation status but omitting member names, individual loan details and free-text cash notes. Explicit checkbox enables detailed minutes, and the exact outgoing text can be previewed; WhatsApp is shown only when the complete selected text fits. Draft Close screen directs users to verified reports rather than opening an external share. Records no longer displays a tamper warning while verification is pending, and local CSV generation is discarded if the selected snapshot changes. Added multilingual integration and browser consent/cancellation regressions; full browser/Vitest execution remains unverified.

- Optional native on-device voice mode: browser language-pack availability/install controls, fail-closed local recognition and matching local synthesis (or bundled prompts), no cloud parser fallback, offline listening permitted only when explicitly selected. No new model dependency or mandatory model download. MediaRecorder stop watchdog and empty capture guard added. 14 isolated mocked capability assertions passed; native language availability, real microphone and full browser/build validation remain outstanding. API reference: https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition/available_static and install_static.

- Local mode preference follow-up: device preference changes cancel active mic/audio and refresh the settings engine status, including cross-tab changes. A failed storage write keeps the explicitly chosen session mode rather than reverting to an older saved value. Network-only banners do not block local hands-free capture. 8 isolated preference assertions passed; full browser execution remains outstanding.

- Judge evidence: anonymous per-run speech benchmark export separates typed and microphone trials, records engine counts, first-attempt success, retries, overrides, errors and latency percentiles without names or transcripts. Fixed the misleading all-first-try-success banner and tightened benchmark attendance/approval checks. 21 isolated evidence assertions passed; no real user result fabricated and full browser/Vitest execution remains outstanding.
