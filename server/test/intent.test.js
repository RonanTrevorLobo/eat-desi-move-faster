import test from 'node:test';
import assert from 'node:assert/strict';
import { detectIntent, significantWords } from '../src/utils/intent.js';

const cases = [
  // knowledge / health questions -> info (text answer, at most 1 card)
  ['why is protein important after a workout', 'info'],
  ['is it good to eat 3 meals a day', 'info'],
  ['How much protein should I eat per day?', 'info'],
  ['Is paneer good for weight loss?', 'info'],
  ['Should I eat paneer or tofu for protein?', 'info'],
  ['does turmeric really help with inflammation', 'info'],
  ['is a weekly plan good for weight loss?', 'info'], // a question ABOUT plans, not a request for one
  // recipe requests -> recipes (cards, as before)
  ['high protein dinner', 'recipes'],
  ['Quick South Indian breakfast', 'recipes'],
  ['I have onion, tomato and paneer. What can I cook?', 'recipes'],
  ['what can I cook with paneer', 'recipes'],
  ['Suggest a healthy dinner', 'recipes'],
  ['how to make dal tadka', 'recipes'],
  ['What is a good high protein dinner?', 'recipes'],
  ['dinner ideas under 400 kcal', 'recipes'],
  ['onion tomato', 'recipes'], // nothing recognised -> old behaviour
  // meal plans
  ['weekly meal plan', 'plan'],
  ['Daily meal plan', 'plan'],
  ['make me a 7 day plan', 'plan'],
  // "plan" / "week" only count as whole words
  ['plant based dinner', 'recipes'],
  ['something light for the weekend', 'recipes'],
];
for (const [message, expected] of cases) {
  test(`intent: "${message}" -> ${expected}`, () => assert.equal(detectIntent(message), expected));
}

test('a message the rules cannot settle is "ambiguous" (the AI may then be asked)', () => {
  assert.equal(detectIntent('Should I skip dinner'), 'ambiguous');
});

test('significantWords keeps food words and drops filler', () => {
  assert.deepEqual(significantWords('Is paneer good for weight loss?'), ['paneer', 'weight', 'loss']);
  assert.deepEqual(significantWords('why is it important'), []);
});
