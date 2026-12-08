import assert from 'node:assert/strict';
import { setTimeout } from 'node:timers/promises';

const baseUrl = process.env.N8N_URL || 'http://localhost:5678';
const intakeUrl = new URL('/webhook/recruitment-demo/intake', baseUrl);
const candidateId = 'SYN-001';

function post(url, payload) {
  return fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(10_000),
  });
}

async function start() {
  const response = await post(intakeUrl, { candidateId });
  assert.equal(response.status, 202);
  const packet = await response.json();
  assert.equal(packet.status, 'pending_review');
  assert.equal(packet.candidateId, candidateId);
  assert.equal(packet.evidence[0].line, 1);
  return packet.reviewUrl;
}

async function review(url, payload) {
  // Intake can respond just before the Wait node registers its webhook.
  for (let attempt = 0; attempt < 8; attempt++) {
    await setTimeout(250);
    const response = await post(url, payload);
    if (response.status !== 404 || attempt === 7) {
      assert.equal(response.status, 200, await response.clone().text());
      return response.json();
    }
    await response.body.cancel();
  }
}

const invalid = await post(intakeUrl, { candidateId: 'SYN-999' });
assert.equal(invalid.status, 400);
assert.equal((await invalid.json()).reviewUrl, undefined);

const rejectedReview = await review(await start(), { candidateId: 'SYN-002', acknowledged: true });
assert.equal(rejectedReview.status, 'review_not_recorded');

const completedReview = await review(await start(), { candidateId, acknowledged: true });
assert.deepEqual(completedReview, { candidateId, status: 'review_acknowledged' });
console.log('Passed live n8n intake, validation and review handoff checks.');
