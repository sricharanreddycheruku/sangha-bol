# Phone line (optional, off by default)

A member can ring a Twilio number, say her name, say her savings, hear it read back and say yes. This is built and tested with simulated webhooks only; it has not been run on a live call.

What it does
- Greets in the group language (Telugu, Hindi or Indian English), asks the member's name, then her savings in rupees.
- Reads the amount back and waits for a spoken yes. A no asks the amount again; unclear speech is asked twice more, then the call ends.
- A yes writes one line to `data/phone/pending.jsonl` (member, amount, call id, what was heard). It never changes the books: the secretary confirms the line in the app. The secretary sees the lines on the Records screen ("Phone entries"), hears each read back, and a yes there saves it as a normal savings turn in the open meeting (she must be marked present and have no turn yet); a no marks it rejected.
- Replies are TwiML with `Content-Type: text/xml; charset=utf-8`. Voices are Twilio Say with Google Chirp3-HD voices (te-IN, hi-IN, en-IN); speech input is `<Gather input="speech">` with the same locale. Twilio documents te-IN speech recognition only in its older language table, so test Telugu on your trial number first; set `PHONE_SPEECH_MODEL` (for example `googlev2_telephony_short`) if the default model does not hear well.

Twilio trial steps (free trial credit, verified numbers only)
1. Create a Twilio trial account and get a trial voice number. Trial calls only reach numbers you have verified in the console.
2. Start the app with the environment variables below.
3. Expose the server over HTTPS, for example `cloudflared tunnel --url http://localhost:8080` or `ngrok http 8080`.
4. In the Twilio console, set the number's "A call comes in" webhook to `POST https://<your-url>/api/phone/voice`.
5. Ring the number from a verified phone.

Environment variables
- `TWILIO_ACCOUNT_SID`: turns the feature on (without it every `/api/phone/*` request is a 404).
- `PHONE_GROUPS`: JSON keyed by the Twilio number that was called, for example `{"+15550001111":{"name":"Sangha","lang":"te","members":["Lakshmi","Sita"]}}`. `lang` is `te`, `hi` or `en`.
- `TWILIO_AUTH_TOKEN`: required for the call webhooks (`voice`, `name`, `amount`, `confirm`); without it they are a 404. Every call must carry a valid `X-Twilio-Signature` or it gets 403.
- `PHONE_PUBLIC_URL`: the public base URL (for example `https://abc.ngrok.app`); needed behind a tunnel or proxy so the signature is checked against the URL Twilio called.
- `PHONE_ADMIN_TOKEN`: the key the secretary types once in the Records card. `GET /api/phone/pending` lists waiting lines and `POST /api/phone/pending/<id>` with `{"status":"done"|"rejected"}` marks one; both need `Authorization: Bearer <key>` and are 404 without this variable.
- `PHONE_SPEECH_MODEL`, `PHONE_DIR`: optional speech model and the folder for pending lines.

Tests: `npx vitest run tests/phone.test.mjs` (simulated POSTs, no network).
