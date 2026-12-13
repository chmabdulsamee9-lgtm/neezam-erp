import { test } from 'node:test';
import assert from 'node:assert/strict';
import { budgetTiers, planCampaign, lowestPrice, recommendedCreatives, neeziEnhancements } from './neeziPlan.js';

const shape = (p) => p.adsets.map((s) => s.ads.map((a) => `v${a.creative + 1}${'abcd'[a.text]}`).join(' '));

test('budget: 60% minimum, 120% recommended of the lowest variant price', () => {
  assert.equal(lowestPrice({ variants: [{ price: '1499' }, { price: '1199' }] }), 1199);
  assert.deepEqual(budgetTiers(1199), { min: 719, recommended: 1439 });
  assert.equal(recommendedCreatives(1439, 1199), 4);
  assert.equal(recommendedCreatives(719, 1199), 2);
});

test('recommended budget: 2 ad sets x 2 ads; creatives in turn, a repeated creative gets another text', () => {
  assert.deepEqual(shape(planCampaign({ budget: 1439, price: 1199, creatives: 4 })), ['v1a v2a', 'v3a v4a']);
  assert.deepEqual(shape(planCampaign({ budget: 1439, price: 1199, creatives: 3 })), ['v1a v2a', 'v3a v1b']);
  assert.deepEqual(shape(planCampaign({ budget: 1439, price: 1199, creatives: 2 })), ['v1a v2a', 'v1b v2b']);
  assert.deepEqual(shape(planCampaign({ budget: 1439, price: 1199, creatives: 1 })), ['v1a v1b', 'v1c v1d']);
  const p = planCampaign({ budget: 1439, price: 1199, creatives: 4 });
  assert.deepEqual(p.adsets.map((s) => s.budget), [720, 720]);
  assert.equal(p.texts, 1);
});

test('minimum budget: 1 ad set with 2 ads', () => {
  assert.deepEqual(shape(planCampaign({ budget: 719, price: 1199, creatives: 2 })), ['v1a v2a']);
  assert.deepEqual(shape(planCampaign({ budget: 719, price: 1199, creatives: 1 })), ['v1a v1b']);
  assert.equal(planCampaign({ budget: 719, price: 1199, creatives: 1 }).texts, 2);
});

test('enhancements: the four on, others off; standard can be left out', () => {
  const s = neeziEnhancements().creative_features_spec;
  assert.equal(s.inline_comment.enroll_status, 'OPT_IN');
  assert.equal(s.text_optimizations.enroll_status, 'OPT_OUT');
  assert.equal(neeziEnhancements({ withStandard: false }).creative_features_spec.standard_enhancements, undefined);
});
