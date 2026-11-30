import test from 'node:test';
import assert from 'node:assert/strict';
import { parseVoiceInputRuleBased } from '../src/utils/voiceParser.js';

test('parses Hindi/Hinglish crop and quantity', () => {
  const res = parseVoiceInputRuleBased('Maine 20 quintal gehun becha', 'crop');
  assert.equal(res.ok, true);
  assert.equal(res.cropName, 'Wheat');
  assert.equal(res.quantity, 20);
  assert.equal(res.unit, 'Quintal');
});

test('parses Hindi word numbers for rice and price', () => {
  const cropRes = parseVoiceInputRuleBased('Pachas quintal chawal', 'crop');
  assert.equal(cropRes.ok, true);
  assert.equal(cropRes.cropName, 'Rice');
  assert.equal(cropRes.quantity, 50);

  const priceRes = parseVoiceInputRuleBased('Do hazaar rupaye prati quintal', 'price');
  assert.equal(priceRes.ok, true);
  assert.equal(priceRes.pricePerUnit, 2000);
});

test('parses Telugu crop expressions', () => {
  const res = parseVoiceInputRuleBased('Nenu 10 kilo tamata ammanu', 'crop');
  assert.equal(res.ok, true);
  assert.equal(res.cropName, 'Tomatoes');
  assert.equal(res.quantity, 10);
  assert.equal(res.unit, 'Kg');
});

test('parses deductions cleanly', () => {
  const res = parseVoiceInputRuleBased('500 rupaye transport ke aur 200 rupaye mandi charge', 'deductions');
  assert.equal(res.ok, true);
  assert.equal(res.transportCharge, 500);
  assert.equal(res.mandiFee, 200);
});

test('flags ambiguous quantity for clarification', () => {
  const res = parseVoiceInputRuleBased('20 ya 12 quintal gehun', 'crop');
  assert.equal(res.ok, false);
  assert.equal(res.reason, 'ambiguous_qty');
  assert.deepEqual(res.candidates, [20, 12]);
});
