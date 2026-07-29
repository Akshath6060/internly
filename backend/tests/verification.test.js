import test from 'node:test';
import assert from 'node:assert/strict';
import { verifyInternship } from '../services/internshipVerificationService.js';

test('strong scam indicators are rejected, not just flagged', async () => {
  const result = await verifyInternship({
    title: 'Developer Intern', companyName: 'Example', companyDomain: 'example.com',
    description: 'Pay a registration fee and send bank details.', applicationUrl: 'http://bit.ly/example',
    applicationDeadline: new Date(Date.now() + 86400000), stipend: { maximum: 20000 }
  }, { checkDns: false });
  assert.equal(result.verificationStatus, 'rejected');
  assert.ok(result.verificationScore < 45);
  assert.match(result.verificationExplanation, /not proof/i);
});

test('a clean HTTPS listing on the official domain is verified', async () => {
  const result = await verifyInternship({
    title: 'Developer Intern', companyName: 'Example', companyDomain: 'example.com',
    description: 'Build accessible interfaces with a product team.', applicationUrl: 'https://example.com/careers/1',
    applicationDeadline: new Date(Date.now() + 86400000), stipend: { maximum: 20000 }
  }, { checkDns: false });
  assert.equal(result.verificationStatus, 'verified');
  assert.ok(result.verificationSignals.some(item => item.code === 'https'));
  assert.ok(result.verificationSignals.some(item => item.code === 'domain_match'));
});

test('an uncertain listing with missing details is flagged for manual review', async () => {
  const result = await verifyInternship({
    title: 'Developer Intern', companyName: '', companyDomain: 'example.com',
    description: '', applicationUrl: 'https://example.com/careers/2', applicationDeadline: null
  }, { checkDns: false });
  assert.equal(result.verificationStatus, 'flagged');
});

test('an expired deadline and unrealistic stipend both reduce the score', async () => {
  const result = await verifyInternship({
    title: 'Developer Intern', companyName: 'Example', companyDomain: 'example.com',
    description: 'Build things.', applicationUrl: 'https://example.com/careers/3',
    applicationDeadline: new Date(Date.now() - 86400000), stipend: { maximum: 5000000 }
  }, { checkDns: false });
  assert.ok(result.verificationSignals.some(item => item.code === 'expired_deadline'));
  assert.ok(result.verificationSignals.some(item => item.code === 'unrealistic_stipend'));
});

test('never claims verification is a guarantee', async () => {
  const result = await verifyInternship({
    title: 'Developer Intern', companyName: 'Example', companyDomain: 'example.com',
    description: 'Build things.', applicationUrl: 'https://example.com/careers/4',
    applicationDeadline: new Date(Date.now() + 86400000)
  }, { checkDns: false });
  assert.match(result.verificationExplanation, /not proof of legitimacy/i);
});
