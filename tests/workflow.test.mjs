import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

const workflow = JSON.parse(await readFile(new URL('../workflow/recruitment.json', import.meta.url), 'utf8'));
const nodes = new Map(workflow.nodes.map(node => [node.name, node]));

function runCode(name, input, upstream) {
  const code = nodes.get(name).parameters.jsCode;
  const result = new Function('$input', '$', code)(
    { first: () => ({ json: input }) },
    key => {
      assert.equal(key, 'Collect Synthetic Evidence');
      return { first: () => ({ json: upstream }) };
    },
  );
  return result[0].json;
}

function collect(body) {
  return runCode('Collect Synthetic Evidence', { body });
}

test('both fixture packets contain exact quotations and traceable source lines', async () => {
  for (const candidateId of ['SYN-001', 'SYN-002']) {
    const packet = collect({ candidateId });
    assert.equal(packet.status, 'pending_review');
    assert.equal(packet.candidateId, candidateId);
    assert.equal(packet.evidence.length, 3);
    const source = (await readFile(new URL('../' + packet.source, import.meta.url), 'utf8')).trim().split('\n');
    for (const entry of packet.evidence) {
      assert.equal(source[entry.line - 1], entry.quote);
      assert.ok(entry.quote.startsWith(entry.section + ': '));
    }
    assert.deepEqual(Object.keys(packet), ['status', 'candidateId', 'source', 'evidence', 'reviewerInstruction']);
  }
});

test('intake rejects unknown IDs, free text, extra keys and malformed bodies', () => {
  for (const body of [undefined, null, 'SYN-001', [], { candidateId: 'constructor' },
    { candidateId: 'SYN-999' }, { candidateId: 'SYN-001', text: 'Unexpected data' }]) {
    assert.equal(collect(body).status, 'invalid_request');
  }
});

test('review requires an explicit boolean and the exact fixture ID', () => {
  const packet = collect({ candidateId: 'SYN-001' });
  for (const body of [{}, { acknowledged: 'true', candidateId: 'SYN-001' },
    { acknowledged: true, candidateId: 'SYN-002' },
    { acknowledged: true, candidateId: 'SYN-001', decision: 'hire' }]) {
    assert.equal(runCode('Record Acknowledgment', { body }, packet).status, 'review_not_recorded');
  }
  const body = { candidateId: 'SYN-001', acknowledged: true };
  assert.deepEqual(runCode('Record Acknowledgment', { body }, packet), {
    candidateId: 'SYN-001', status: 'review_acknowledged',
  });
});

test('timeout cannot be recorded as a human review', () => {
  const packet = collect({ candidateId: 'SYN-001' });
  assert.equal(runCode('Record Acknowledgment', packet, packet).status, 'expired');
});

test('workflow routes valid intake through the wait node and stops invalid intake', () => {
  const branches = workflow.connections['Review Required?'].main;
  assert.equal(branches[0][0].node, 'Wait for Reviewer');
  assert.deepEqual(branches[1], []);
  const wait = nodes.get('Wait for Reviewer').parameters;
  assert.equal(wait.resume, 'webhook');
  assert.equal(wait.httpMethod, 'POST');
  assert.equal(wait.limitWaitTime, true);
  assert.equal(workflow.connections['Wait for Reviewer'].main[0][0].node, 'Record Acknowledgment');
});
