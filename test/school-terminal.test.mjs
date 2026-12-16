import test from 'node:test';
import assert from 'node:assert/strict';
import { runSchoolVerification } from '../src/school-terminal.mjs';

const pending = { status: 'pending', requestId: '00000000-0000-4000-8000-000000000001', challenge: 'ABCD012345', reviewContact: 'review@example.test' };

test('a student can request a badge with or without school matching in a private terminal', async () => {
  for (const optIn of [true, false]) {
    const contact = [];
    const replies = ['同意', optIn ? '同意' : '', 'Example Holder', 'EXAMPLE000000001'];
    const writes = [];
    const client = {
      getSchoolVerification: async () => ({ data: { status: 'unverified', available: true } }),
      submitSchoolVerification: async body => {
        writes.push(body);
        return { data: pending };
      },
    };
    const hidden = [];
    const terminal = callback => callback(async (_label, options) => {
      hidden.push(options?.hidden === true);
      return replies.shift();
    });
    const response = await runSchoolVerification(client, terminal, line => contact.push(line));
    assert.deepEqual(hidden, [false, false, true, true]);
    assert.deepEqual(writes, [{ consent: true, schoolMatchingConsent: optIn, holderName: 'Example Holder', reportCode: 'EXAMPLE000000001' }]);
    assert.deepEqual(response, { status: 'pending', schoolMatchingEligible: false });
    assert.ok(contact.some(line => line.includes(pending.challenge)));
    assert.ok(!contact.some(line => line.includes('Example Holder') || line.includes('EXAMPLE000000001')));
  }
});

test('canceling an application or checking an existing badge performs no write; withdrawal requires an explicit response', async () => {
  let writes = 0;
  const client = {
    getSchoolVerification: async () => ({ data: { status: 'unverified', available: true } }),
    withdrawSchoolVerification: async () => { writes++; },
  };
  const enter = answer => callback => callback(async () => answer);
  assert.equal((await runSchoolVerification(client, enter(''), () => {})).status, 'unverified');
  client.getSchoolVerification = async () => ({ data: { status: 'verified', schoolMatchingEligible: true } });
  assert.equal((await runSchoolVerification(client, enter(''), () => {})).schoolMatchingEligible, true);
  assert.equal(writes, 0);
  assert.equal((await runSchoolVerification(client, enter('撤回'), () => {})).status, 'unverified');
  assert.equal(writes, 1);
});
