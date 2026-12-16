import assert from 'node:assert/strict';
import test from 'node:test';
import { runWorkVerification } from '../src/work-terminal.mjs';

test('work verification sends after the mailbox prompt and accepts its code only at the private prompt', async () => {
  const calls = [];
  const mailbox = 'demo@org.example';
  const api = {
    async sendWorkCode(email) { calls.push(['send', email]); },
    async verifyWorkCode(email, code) { calls.push(['verify', email, code]); },
  };
  const local = async interact => interact(async (_label, { hidden = false } = {}) => {
    calls.push(['prompt', hidden]);
    return hidden ? '135790' : mailbox;
  });
  const result = await runWorkVerification(api, local);
  assert.deepEqual(calls, [['prompt', false], ['send', mailbox], ['prompt', true], ['verify', mailbox, '135790']]);
  assert.deepEqual(result, { verified: true });
});

test('work verification rejects unprompted or invalid input before sending a code', async () => {
  const shouldNotSend = { sendWorkCode() { assert.fail('should not send'); } };
  await assert.rejects(runWorkVerification(shouldNotSend, interact => interact(async () => 'invalid')), { code: 'INVALID_INPUT' });
  await assert.rejects(runWorkVerification(shouldNotSend, async () => { throw new Error('cancelled'); }), /cancelled/);
});
