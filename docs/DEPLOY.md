# Run Sangha Bol

## Local judge run

From the repository root, run:

```sh
docker compose up --build
```

Open [the app on port 8080](http://localhost:8080). Both keys are optional. Start a meeting, mark attendance, switch to the keypad for payments, close the meeting and open Reports. Stop the stack with `docker compose down`. The Compose volume keeps sync files across container restarts.

To run outside Docker with Node.js 22:

```sh
npm ci
npm run build
node server.mjs
```

The server uses port 8080 by default. Set `PORT` in the shell to use another port. The health check is `GET /healthz`. The keypad, typed entry and local books work without service credentials.

## Try a payment correction

Use the sample group on the home screen. Select English for the labels below. The text box also accepts Telugu and Roman Telugu.

1. Select **Start meeting**, **All present**, then **Go to turns**.
2. Open **Type**. Enter `podupu 100, podupu 150` or `podupu 100 kattaledu` (did not pay 100 in savings). The app asks you to repeat the entry. The first member's payment stays unrecorded.
3. Enter `anni` to read back the first member's amounts due. Choose **Yes, save** to move to the second member.
4. Enter `vaayida 500 kaadu 400`. Check that the read-back says 400 for the instalment, then choose **Yes, save**.
5. For each remaining member, choose **All as due** and **Yes, save**. On the loans screen select **Close meeting**, then **Yes, lock**. Open **Reports** from Home to inspect the committed totals.

For an automatic walkthrough with no speech input, open [Play sample meeting](http://localhost:8080/?play). It uses a separate sample session and closes with a cash withdrawal of ₹4,850.

## Render Blueprint

1. In an existing Render account, open **New → Blueprint**. Connect the Sangha Bol repository and select the branch containing `render.yaml`. For a private repository, grant Render access to that repository.
2. Review the preview for one **Free** Docker web service with health check path `/healthz`. Render builds the root Dockerfile and supplies the listening port.
3. Add optional secrets through the Render dashboard. `SARVAM_API_KEY` enables speech services and the Sarvam parsing fallback. `GEMINI_API_KEY` enables Gemini parsing. Keep the values in the service environment. For a keyless deployment, leave them empty or omit them in the service environment.
4. Apply the Blueprint when ready. After the build is healthy, open the service URL and confirm that `/healthz` returns `ok`. Check `/api/caps` to see which services are enabled, then finish a keypad meeting and open Reports.

Free Render instances can sleep. Files written to the server for sync are temporary and can disappear after an instance restart, spin-down, or redeploy. Keep a backup exported from the app. The books in each browser remain in that browser's storage. [Render free service limits](https://render.com/docs/free).

## Offline check

Open the app once over HTTPS or on localhost and wait for the service worker installation to finish. Then disconnect the browser, reload the page and use the keypad. Reload again and open Reports to check the saved meeting. The direct Reports link at `/?screen=reports` also opens the books already on this device. Speech recognition needs internet. On Android Chrome, use the browser's install option when it is available.
