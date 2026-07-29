import test from 'node:test';
import assert from 'node:assert/strict';
import { verifyInternship } from '../services/verificationService.js';

test('flags fee requests and never claims absolute safety', async () => {
  const result = await verifyInternship({
    title: 'Developer Intern', companyName: 'Example', companyDomain: 'example.com',
    description: 'Pay a registration fee and send bank details.', applicationUrl: 'http://bit.ly/example',
    applicationDeadline: new Date(Date.now() + 86400000), stipend: { maximum: 20000 }
  }, { checkDns: false });
  assert.equal(result.verificationStatus, 'flagged');
  assert.ok(result.verificationScore < 50);
  assert.match(result.verificationExplanation, /not proof/i);
});

test('a clean HTTPS listing receives positive signals', async () => {
  const result = await verifyInternship({
    title: 'Developer Intern', companyName: 'Example', companyDomain: 'example.com',
    description: 'Build accessible interfaces with a product team.', applicationUrl: 'https://example.com/careers/1',
    applicationDeadline: new Date(Date.now() + 86400000), stipend: { maximum: 20000 }
  }, { checkDns: false });
  assert.ok(result.verificationSignals.some(item => item.code === 'https'));
  assert.ok(result.verificationSignals.some(item => item.code === 'domain_match'));
});
