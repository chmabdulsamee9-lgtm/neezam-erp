import { test } from 'node:test';
import assert from 'node:assert/strict';
import { budgetTiers, planCampaign, lowestPrice, recommendedCreatives, budgetOptions, budgetStep, neeziEnhancements } from './neeziPlan.js';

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
  assert.deepEqual(shape(planCampaign({ budget: 1439, price: 1199, creatives: 2 })), ['v1a v2a'], 'one ad set per two creatives');
  assert.deepEqual(shape(planCampaign({ budget: 1439, price: 1199, creatives: 1 })), ['v1a v1b'], 'a creative is used twice at most');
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

test('budget steps: each minimum in the budget is one ad set with two creatives', () => {
  assert.deepEqual(budgetOptions(1199).map((o) => [o.budget, o.adsets, o.creatives]), [[719, 1, 2], [1439, 2, 4], [2158, 3, 6], [2878, 4, 8], [3597, 5, 10]]);
  for (const price of [1199, 999, 1370, 2499, 449]) for (const o of budgetOptions(price)) {
    assert.equal(budgetStep(o.budget, price), o.x);
    assert.equal(planCampaign({ budget: o.budget, price, creatives: o.creatives }).adsets.length, o.x);
  }
  assert.equal(budgetStep(2500, 1199), 3, 'in between: the step below');
  assert.equal(recommendedCreatives(10000, 1199), 26);
});

test('fewer creatives than the budget asks for', () => {
  const at = (x, creatives) => shape(planCampaign({ budget: Math.round(1199 * 0.6 * x), price: 1199, creatives }));
  assert.deepEqual(at(4, 6), ['v1a v2a', 'v3a v4a', 'v5a v6a']);
  assert.deepEqual(at(5, 4), ['v1a v2a', 'v3a v4a', 'v1b v2b']);
  assert.equal(at(5, 6).length, 3); assert.equal(at(5, 8).length, 4); assert.equal(at(5, 2).length, 2);
  assert.equal(at(6, 4).length, 3); assert.equal(at(6, 8).length, 4);
  assert.equal(planCampaign({ budget: 10000, price: 1199, creatives: 4 }).adsets.length, 4);
  assert.equal(planCampaign({ budget: 10000, price: 1199, creatives: 10 }).adsets.length, 7);
  for (let x = 1; x <= 14; x++) for (let c = 1; c <= 28; c++) {
    const p = planCampaign({ budget: Math.round(1199 * 0.6 * x), price: 1199, creatives: c });
    assert.ok(p.texts <= 2 && p.adsets.length <= x);
    for (const s of p.adsets) { assert.equal(s.ads.length, 2); if (c > 1) assert.notEqual(s.ads[0].creative, s.ads[1].creative); }
  }
});
