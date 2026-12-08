# Recruitment Evidence Review

An n8n Community Edition portfolio demo for preparing a traceable evidence packet that a recruitment coordinator can check. The intake takes one ID from two built-in synthetic résumés. The workflow returns exact résumé lines, waits up to 15 minutes for a human to compare the packet with its source, then records an explicit acknowledgment in the n8n execution.

## Architecture

```mermaid
flowchart LR
  Intake[POST synthetic fixture ID] --> Evidence[Collect exact source lines]
  Evidence --> Packet[Return evidence or validation error]
  Packet --> Valid{Valid fixture?}
  Valid -->|Yes| Wait[Wait for reviewer]
  Valid -->|No| Stop[End execution]
  Reviewer[Human compares packet and source] -->|POST acknowledgment| Wait
  Wait --> Record[Record acknowledgment, invalid reply, or expiry]
```

The workflow has no scoring, ranking, screening recommendation, candidate messaging or employment outcome. The review verifies the evidence packet's accuracy. It uses no model, provider key, real résumé uploads, or external request. The companion projects can use GroqCloud for their text-generation tasks.

## Local setup

1. Install Docker with Docker Compose v2, then run `cp .env.example .env` and `docker compose up -d` from this directory. The Compose file pins n8n and binds the service to loopback. The volume holds the editor account, workflow and execution data.
2. Open [the local editor](http://localhost:5678) and create the local owner account. If you changed `N8N_PORT`, use that port in the URL and commands.
3. Create a workflow, use **Import from File** to load `workflow/recruitment.json`, and publish it in the local editor to register the webhook. The word “publish” in the editor means activate the workflow on this local instance.
4. Send the sample intake and retain the returned `reviewUrl`.

```sh
curl --fail-with-body -sS http://localhost:5678/webhook/recruitment-demo/intake \
  -H 'Content-Type: application/json' -d @samples/intake.json
```

5. Open `samples/SYN-001.txt` and compare each quoted line with the packet. Copy the returned URL into `review_url` as shown below, then submit an acknowledgment by hand.

```sh
review_url='paste the reviewUrl here'
curl --fail-with-body -sS "$review_url" \
  -H 'Content-Type: application/json' -d @samples/acknowledge.json
```

A correct acknowledgment returns `review_acknowledged`. A mismatched fixture ID or an acknowledgment other than JSON `true` produces `review_not_recorded` and closes that execution. To retry an invalid submission, send a new intake. When the wait reaches its deadline, the execution ends as `expired`. Inspect the final node output in **Executions**.

## Test and operate

- Run `node --test tests/workflow.test.mjs` for fixture fidelity, input validation, acknowledgment checks, expiry handling and workflow routing. Tests execute the JavaScript stored inside the importable artifact.
- With n8n running and the workflow published locally, run `node tests/smoke.mjs` for HTTP intake, invalid intake, rejected acknowledgment and successfully resumed review. For a different port, set `N8N_URL` to its base URL.
- The loopback webhook models a trusted single-user demo. Any local caller that can reach a review URL can acknowledge the packet, so the demo does not identify the reviewer. A shared deployment would require authenticated reviewer identity, authorization and controlled request retention. n8n saves execution data locally for up to the configured pruning age. Submit only the supplied fixtures.
- To stop the editor while preserving the volume, run `docker compose down`.

## Live run

Synthetic intake and human acknowledgment from the native n8n 2.50.8 smoke test. The localhost review URL is omitted from this capture. Docker Compose is supplied for setup. Verification used the native n8n runtime on localhost.

![Captured HTTP responses from the live workflow](docs/live-response.png)

[n8n Wait node documentation](https://docs.n8n.io/integrations/builtin/core-nodes/n8n-nodes-base.wait/)
