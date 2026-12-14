# Sentinel plugin for Coop

A [Coop](https://github.com/roostorg/coop) integration plugin that adds a
**Sentinel Rare Class Affinity** signal to Coop's rule builder. For each
evaluated message, the signal sends that message and the earlier messages in
its thread to a self-hosted [Sentinel API](https://github.com/UMass-Rescue/sentinel-api/blob/main/README.md). The API returns a score from
0 to 1; a higher score means the conversation is more similar to examples of a
rare harmful pattern, such as grooming, than to examples of normal
conversation.

Sentinel, from [Roblox/sentinel](https://github.com/Roblox/sentinel), compares
text with two example banks that each deployment curates: a **positive** bank
of rare, harmful examples and a **negative** bank of common, normal examples.
Such patterns typically span several messages, which is why the signal scores
a message together with the earlier messages in its thread.

Trust and safety teams that run Coop use the signal in rules to flag or route
conversations that resemble their positive bank. The plugin runs inside Coop's
server, and each Coop organization configures the URL of its own Sentinel API.

```mermaid
flowchart LR
  A[Message submitted to Coop] --> B[Coop rule runs the Sentinel signal]
  B -- earlier messages + current one --> C[Sentinel API /score]
  C -- score 0 to 1 --> B
  B --> D[Rule compares score with its threshold]
```

## Prerequisites

- A Coop deployment that supports plugin evaluation context
  (`@roostorg/coop-types` 3.0.0 or later), running on Node.js 22.12 or later.
- A running Sentinel API with banks loaded, reachable from Coop's server. The
  [Sentinel API README](https://github.com/UMass-Rescue/sentinel-api/blob/main/README.md) describes how to build and run it.
- An item type that stores the message text in a string field and has its
  **Thread** field role set. Coop uses that role to find earlier messages.

## Install and enable

1. From the Coop repository root, add the package to the server:

   ```bash
   pnpm --filter server add @umass-rescue/coop-integration-sentinel
   ```

   For container deployments, add it before building the server and worker
   images.

2. Enable it in Coop's integrations config (`server/integrations.config.json`,
   or the path in `INTEGRATIONS_CONFIG_PATH`):

   ```json
   {
     "integrations": [
       {
         "package": "@umass-rescue/coop-integration-sentinel",
         "enabled": true
       }
     ]
   }
   ```

3. Restart Coop. **Sentinel** then appears on the Integrations page.

## Configure

On Coop's Integrations page, open **Sentinel** and enter the settings below.
Each organization has its own settings.

| Setting                   | Required | Allowed values | If blank                                                                        |
| ------------------------- | -------- | -------------- | ------------------------------------------------------------------------------- |
| Sentinel API URL          | Yes      | http(s) URL    | The signal is disabled                                                          |
| Earlier messages to score | No       | 0 to 50        | 50; 0 scores only the current message                                           |
| Thread window (minutes)   | No       | Greater than 0 | No window; only Coop's thread limits apply (see How scoring works)              |
| Top K                     | No       | 1 to 100       | The Sentinel API default: 5, unless the API sets `SENTINEL_DEFAULT_TOP_K`       |
| Minimum score to consider | No       | 0 to 1         | The Sentinel API default: 0.1, unless the API sets `SENTINEL_DEFAULT_MIN_SCORE` |

The signal is shown as disabled, with the reason, until the URL is valid, the
API responds to `GET /health`, and the API has banks loaded.

## How scoring works

- Coop passes up to 50 earlier messages in the thread, oldest first, from the
  90 days before the current message. Coop's item store keeps messages for 30
  days by default, so with that default no earlier message is older than 30
  days. The plugin drops messages outside the thread window, keeps the most
  recent messages up to the **Earlier messages to score** setting, and sends
  them with the current message to `POST /score`.
- Earlier messages are read from the same field the rule scores. Coop versions
  before `@roostorg/coop-types` 3.1.0 do not name that field, so the plugin
  reads the field named `text`. On those versions, item types that keep the
  message in another field are scored on the current message alone.
- The thread window is measured from the current message's **Created At**
  field. When the current message has none, it is measured from the newest
  earlier message that has one. Earlier messages without that field are kept.
- The Sentinel API combines per-message scores with skewness, which requires
  at least 5 texts (`SENTINEL_DEFAULT_MIN_SIZE_OF_SCORES`). A request with
  fewer texts, such as a single message or a short thread, returns a score of 0.
- When the API cannot be reached, or returns status 429, 502, 503 or 504, the
  plugin retries once within a 10-second limit. When the retry also fails, Coop
  marks the condition as errored for that evaluation and does not retry it.

## Security and privacy

- Message text from the thread is sent to the Sentinel API URL that each
  organization configures. Use an `https://` URL on a network that the
  deployment controls.
- Organization admins choose the URL, and Coop's server makes the request.
  Coop does not restrict where plugins connect, so enable this plugin only
  where organization admins are trusted, or restrict the server's outbound
  network access.
- The plugin does not follow redirects, so message text goes only to the
  configured URL.
- Error messages include the HTTP status only, never response bodies, which
  can echo the scored text.

## Smoke test

The smoke test runs the built plugin against a running Sentinel API with a
six-text synthetic bank.

```bash
# From the sentinel-api repository root: build and start the API.
docker build -t sentinel-api .
mkdir -p data
docker run --rm -d --name sentinel-api -p 8000:8000 \
  -v "$PWD/data:/data" sentinel-api

# In coop-plugin/: build the plugin and run the test.
cd coop-plugin
npm ci && npm run build
npm run smoke-test
```

The script writes six synthetic bank texts to `../data/smoke-test`, builds a
bank from them, scores a six-message thread, and prints
`PASS: scored 6 texts, rare_class_affinity_score=…`. It exits with a nonzero
status on any failure. The API container runs as the `sentinel` user, so on
Linux the `data` folder must be writable by that user (for example,
`chmod a+rwx data`).

Cleanup: `docker stop sentinel-api`, then move `data/smoke-test` to the Trash.

## Development

```bash
npm ci
npm run typecheck
npm test
npm run format:check
npm run build
```

To load a local build in Coop, set the `package` entry in Coop's integrations
config to the absolute path of this folder. Coop resolves a relative path
from the config file's folder when it registers the integration, and from the
server's working directory when it loads the signals, so a relative path works
only when those two folders are the same. For example:

```json
{
  "integrations": [
    { "package": "/path/to/sentinel-api/coop-plugin", "enabled": true }
  ]
}
```

## Releasing

Releases after the first are published to npm from GitHub Actions when a
`coop-plugin-v*` tag is pushed (see `.github/workflows/publish-coop-plugin.yml`).

**First release.** npm accepts a trusted publisher only for a package that
already exists, so version 0.1.0 is published once by hand: a member of the
`umass-rescue` npm organization with two-factor authentication runs
`npm publish --access public` in this folder. The trusted publisher for this
repository, workflow and the `npm-publish` environment is then added in the
package's npm settings. No `coop-plugin-v0.1.0` tag is pushed: the workflow
would try to publish 0.1.0 again, and npm rejects a version that already
exists.

**Later releases:**

1. Set the same new version in `version` in `package.json` and
   `manifest.version` in `src/index.ts`. A test checks that they match.
2. Merge to `main`, then tag that commit with the new version, for example:
   `git tag coop-plugin-v0.1.1 && git push origin coop-plugin-v0.1.1`.

## License

Apache-2.0. See [LICENSE](https://github.com/UMass-Rescue/sentinel-api/blob/main/coop-plugin/LICENSE).
