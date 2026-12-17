# Sentinel plugin for Coop

A [Coop](https://github.com/roostorg/coop) integration plugin that adds a
**Sentinel Rare Class Affinity** signal to Coop's rule builder. For each
evaluated message, the signal sends that message and the earlier messages in
its thread to a self-hosted [Sentinel API](https://github.com/UMass-Rescue/sentinel-api/blob/main/README.md). The signal returns a score
from -1 to 1. A positive score means that some messages resemble examples of a
rare harmful pattern, such as grooming, more than examples of normal
conversation; it generally rises as their share grows toward half of the
scored messages. A negative score means that more than half of the scored
messages resemble the harmful examples. See
[How scoring works](#how-scoring-works).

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
  C -- score -1 to 1 --> B
  B --> D[Rule compares score with its threshold]
```

## Prerequisites

- A Coop deployment that supports plugin evaluation context
  (`@roostorg/coop-types` 3.0.0 or later), running on Node.js 22.12 or later.
- A running Sentinel API with banks loaded, reachable from Coop's server. The
  [Sentinel API README](https://github.com/UMass-Rescue/sentinel-api/blob/main/README.md) describes how to build and run it, and how to
  create and load a bank.
- Two item types in Coop (Settings → Item Types): a **Thread** item type for
  conversations and a **Content** item type for messages. Coop uses the
  message type's **Thread** field role to find earlier messages. Coop requires
  every item type to have at least one field. For example:

  | Item type      | Kind    | Field       | Field type     | Field role                       |
  | -------------- | ------- | ----------- | -------------- | -------------------------------- |
  | `Conversation` | Thread  | `title`     | `STRING`       | None; the field is not required  |
  | `ChatMessage`  | Content | `body`      | `STRING`       | None; the rule scores this field |
  |                |         | `threadId`  | `RELATED_ITEM` | **Thread**                       |
  |                |         | `createdAt` | `DATETIME`     | **Created At**                   |

  Each message submitted to Coop sets `threadId` to
  `{"id": "<conversation ID>", "typeId": "<Conversation item type ID>"}`. Coop
  rejects a `typeId` that is not an item type of the organization. The
  **Created At** field is optional; the thread window uses it.

## Install and enable

1. From the Coop repository root, add the package to the server:

   ```bash
   pnpm --filter server add @rescuelab/coop-integration-sentinel
   ```

   For container deployments, add it before building the server and worker
   images.

2. Enable it in Coop's integrations config (`server/integrations.config.json`,
   or the path in `INTEGRATIONS_CONFIG_PATH`). Add the entry below to the
   existing `integrations` array; the example shows the array with this entry
   only:

   ```json
   {
     "integrations": [
       {
         "package": "@rescuelab/coop-integration-sentinel",
         "enabled": true
       }
     ]
   }
   ```

3. Restart Coop. **Sentinel** then appears on the Integrations page.

## Configure

On Coop's Integrations page (Settings → Integrations), open **Sentinel** and
enter the settings below. Each organization has its own settings.

Coop's server connects to this URL, so `localhost` refers to the machine or
container that runs Coop's server. The placeholder `http://sentinel-api:8000`
applies when Coop and the Sentinel API run as containers on the same Docker
network. When Coop's server runs directly on the host and the API's port 8000
is published on that host, use `http://localhost:8000`.

| Setting                   | Required | Allowed values | If blank                                                                        |
| ------------------------- | -------- | -------------- | ------------------------------------------------------------------------------- |
| Sentinel API URL          | Yes      | http(s) URL    | The signal is disabled                                                          |
| Earlier messages to score | No       | 0 to 50        | 50; 0 scores only the current message                                           |
| Thread window (minutes)   | No       | Greater than 0 | No window; only Coop's thread limits apply (see How scoring works)              |
| Top K                     | No       | 1 to 100       | The Sentinel API default: 5, unless the API sets `SENTINEL_DEFAULT_TOP_K`       |
| Minimum score to consider | No       | 0 to 1         | The Sentinel API default: 0.1, unless the API sets `SENTINEL_DEFAULT_MIN_SCORE` |

The signal is shown as disabled, with the reason, until the URL is valid, the
API responds to `GET /health`, and the API has banks loaded.

## Use the signal in a rule

1. Open Automated Enforcement → Proactive Rules → **Create Rule**, and select
   the message item type, for example `ChatMessage`.
2. Add a condition. Set the input to the message text field (`body` in the
   example above) and the signal to **Sentinel Rare Class Affinity**, then
   choose a comparison and a threshold, for example **greater than** `0`. See
   [How scoring works](#how-scoring-works) before choosing the threshold.
3. Add at least one action; Coop does not save a rule without one.
4. Set the status to **Live** and save.

When the action is **Enqueue for manual review**, the organization needs a
review queue (Review Console → Queues). Coop does not create a queue for a new
organization; the first queue that an organization creates becomes its
default queue. Without a queue, the enqueue action fails for every message
that matches the rule.

## How scoring works

- Coop passes up to 50 earlier messages in the thread, oldest first, from the
  90 days before the current message. Coop's item store keeps messages for 30
  days by default, so with that default no earlier message is older than 30
  days. The plugin drops messages outside the thread window, keeps the most
  recent messages up to the **Earlier messages to score** setting, and sends
  them with the current message to `POST /score`.
- Earlier messages are read from the same field the rule scores.
  `@roostorg/coop-types` versions before 3.1.0 do not name that field, so the
  plugin reads the field named `text`. On those versions, item types that keep
  the message in another field are scored on the current message alone.
- The thread window is measured from the current message's **Created At**
  field. When the current message has none, it is measured from the newest
  earlier message that has one. Earlier messages without that field are kept.
- The Sentinel API combines per-message scores with skewness, which requires
  at least 5 texts (`SENTINEL_DEFAULT_MIN_SIZE_OF_SCORES`). A request with
  fewer texts, such as a single message or a short thread, returns a score of 0.
  An **Earlier messages to score** setting below 4 therefore always produces a
  score of 0.
- Skewness is `(mean - median) / standard deviation` of the per-message
  scores, and ranges from -1 to 1. While fewer than half of the scored
  messages resemble the positive bank, the score is positive and generally
  rises as their share grows. When more than half resemble it, the median
  exceeds the mean and the score is negative. When all scored messages have
  similar scores, the score is near 0, and it is 0 when they are identical.
- A conversation that drifts into the harmful pattern therefore scores
  positive, and generally rises, before the score turns negative. A thread
  that resembles the positive bank from its first messages can score negative
  or near 0 until enough normal messages follow.
- Skewness measures how many messages stand out, not how strongly. When one
  message in a request of N texts scores above 0 and the others score 0, the
  score is approximately 1/√(N−1), whatever that message's own score: 0.5 for
  5 texts and approximately 0.14 for 51 texts. Choose rule thresholds for the
  **Earlier messages to score** setting in use.
- The Sentinel API counts identical messages in one request once, so repeated
  short messages, such as "ok", reduce the number of scored texts and can bring
  a request below the 5-text minimum.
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
The workflow stops without publishing when the tag does not match the version
in `package.json` or when the tagged commit is not on `main`.

A tag ruleset limits creating, updating and deleting `coop-plugin-v*` tags to
repository admins. The `npm-publish` environment accepts only `coop-plugin-v*`
tags, and each run waits for a required reviewer of that environment to
approve it.

**First release.** npm accepts a trusted publisher only for a package that
already exists, so version 0.1.0 was published once by hand: a member of the
`rescuelab` npm organization with two-factor authentication ran
`npm publish --access public` in this folder. Do not create a
`coop-plugin-v0.1.0` tag: the workflow would try to publish 0.1.0 again, and
npm rejects a version that already exists.

**Trusted publisher.** The workflow publishes through an npm trusted publisher
configuration. npm expires a new configuration when no workflow publish
validates it within 2 days of its creation, and an expired configuration
cannot be used or edited. The configuration is therefore created during a
release, with these values in the package's npm settings under
**Trusted Publisher**:

| Field                | Value                                             |
| -------------------- | ------------------------------------------------- |
| Publisher            | GitHub Actions                                    |
| Organization or user | `UMass-Rescue`                                    |
| Repository           | `sentinel-api`                                    |
| Workflow filename    | `publish-coop-plugin.yml`                         |
| Environment name     | `npm-publish`                                     |
| Allowed actions      | `npm publish` allowed; `npm dist-tag` not allowed |

**Later releases:**

1. Set the same new version in `version` in `package.json` and
   `manifest.version` in `src/index.ts`. A test checks that they match.
2. Merge to `main`.
3. Open the package's npm settings. When the trusted publisher was never
   validated and its validation deadline has passed, delete it. When no
   trusted publisher exists, create one with the values above. Complete steps
   4 and 5 before the validation deadline that npm displays for a trusted
   publisher pending validation.
4. A repository admin tags the commit on `main` that sets the new version,
   for example:
   `git tag coop-plugin-v0.1.1 && git push origin coop-plugin-v0.1.1`.
5. A required reviewer of the `npm-publish` environment approves the
   **Publish Coop plugin** run in the repository's **Actions** tab. When the
   run fails, fix the cause and re-run it before the validation deadline;
   after the deadline, repeat step 3.
6. Confirm that `npm view @rescuelab/coop-integration-sentinel version` returns
   the new version and that the trusted publisher no longer shows
   **Pending validation**.

## License

Apache-2.0. See [LICENSE](https://github.com/UMass-Rescue/sentinel-api/blob/main/coop-plugin/LICENSE).

The UMass Rescue Lab logo in `assets/` is not covered by the Apache-2.0
license.
