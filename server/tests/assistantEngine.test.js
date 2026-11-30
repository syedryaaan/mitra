import test from 'node:test';
import assert from 'node:assert/strict';
import { INTENTS, processAssistantTurn } from '../src/utils/assistantEngine.js';

const NOW = new Date();
const THIS_MONTH_ISO = NOW.toISOString();
const LAST_MONTH_DATE = new Date(NOW.getFullYear(), NOW.getMonth() - 1, 12);
const LAST_MONTH_ISO = LAST_MONTH_DATE.toISOString();

const SAMPLE_TRANSACTIONS = [
  {
    id: 'TX-1',
    cropName: 'Wheat',
    quantity: 20,
    unit: 'Quintal',
    pricePerUnit: 2200,
    grossAmount: 44000,
    totalDeductions: 700,
    netAmount: 43300,
    amountReceived: 30000,
    outstandingAmount: 13300,
    paymentStatus: 'Partially Paid',
    transactionDate: THIS_MONTH_ISO,
    mandiName: 'Azadpur Mandi',
  },
  {
    id: 'TX-2',
    cropName: 'Rice',
    quantity: 10,
    unit: 'Quintal',
    pricePerUnit: 2500,
    grossAmount: 25000,
    totalDeductions: 500,
    netAmount: 24500,
    amountReceived: 24500,
    outstandingAmount: 0,
    paymentStatus: 'Fully Paid',
    transactionDate: LAST_MONTH_ISO,
    mandiName: 'Guntur Mandi',
  },
];

test('handles one-shot multi-slot extraction and confirmation to save', () => {
  const turn1 = processAssistantTurn({
    utterance:
      'I sold 20 quintals of wheat at 2200 rupees per quintal. Transport cost was 500 and mandi fees were 200.',
    language: 'en',
  });

  assert.equal(turn1.nextState.draft.active, true);
  assert.equal(turn1.nextState.draft.cropName, 'Wheat');
  assert.equal(turn1.nextState.draft.quantity, 20);
  assert.equal(turn1.nextState.draft.pricePerUnit, 2200);
  assert.equal(turn1.nextState.draft.transportCharge, 500);
  assert.equal(turn1.nextState.draft.mandiFee, 200);
  assert.equal(turn1.nextState.pendingSlot, 'payment');

  const turn2 = processAssistantTurn({
    utterance: 'I received 30000 rupees, remaining is pending',
    language: 'en',
    conversationState: turn1.nextState,
  });
  assert.equal(turn2.nextState.pendingSlot, 'confirm');
  assert.equal(turn2.nextState.draft.amountReceived, 30000);

  const turn3 = processAssistantTurn({
    utterance: 'Yes confirm and save',
    language: 'en',
    conversationState: turn2.nextState,
  });
  assert.equal(turn3.action?.type, 'SAVE_TRANSACTION');
  assert.equal(turn3.action.payload.cropName, 'Wheat');
  assert.equal(turn3.action.payload.amountReceived, 30000);
});

test('supports multi-turn conversation and contextual follow-up replacement', () => {
  let state = {};

  let res = processAssistantTurn({
    utterance: 'Namaste MandiMitra, aaj maine 20 quintal gehun becha',
    language: 'hi',
    conversationState: state,
  });
  state = res.nextState;
  assert.equal(state.draft.cropName, 'Wheat');
  assert.equal(state.draft.quantity, 20);
  assert.equal(state.pendingSlot, 'price');

  res = processAssistantTurn({
    utterance: '2200 rupees',
    language: 'hi',
    conversationState: state,
  });
  state = res.nextState;
  assert.equal(state.draft.pricePerUnit, 2200);
  assert.equal(state.pendingSlot, 'deductions');

  res = processAssistantTurn({
    utterance: 'Add 500 rupees transport',
    language: 'en',
    conversationState: state,
  });
  state = res.nextState;
  assert.equal(state.draft.transportCharge, 500);
  assert.equal(state.lastModifiedField, 'transportCharge');

  res = processAssistantTurn({
    utterance: 'Make it 300 instead',
    language: 'en',
    conversationState: state,
  });
  state = res.nextState;
  assert.equal(state.draft.transportCharge, 300);
});

test('answers real financial analytics queries and handles delete/update confirmations', () => {
  const earnRes = processAssistantTurn({
    utterance: 'How much did I earn this month?',
    language: 'en',
    transactions: SAMPLE_TRANSACTIONS,
  });
  assert.match(earnRes.reply, /43,300/);
  assert.equal(earnRes.cards.length, 1);

  const pendingRes = processAssistantTurn({
    utterance: 'How much money is pending?',
    language: 'en',
    transactions: SAMPLE_TRANSACTIONS,
  });
  assert.match(pendingRes.reply, /13,300/);

  const compareRes = processAssistantTurn({
    utterance: 'Compare this month with last month',
    language: 'en',
    transactions: SAMPLE_TRANSACTIONS,
  });
  assert.match(compareRes.reply, /43,300/);
  assert.match(compareRes.reply, /24,500/);

  const delAsk = processAssistantTurn({
    utterance: 'Delete my wheat transaction',
    language: 'en',
    transactions: SAMPLE_TRANSACTIONS,
  });
  assert.equal(delAsk.action, null);
  assert.equal(delAsk.nextState.pendingConfirmation?.type, 'delete');
  assert.equal(delAsk.nextState.pendingConfirmation?.targetId, 'TX-1');

  const delConfirm = processAssistantTurn({
    utterance: 'Yes delete it',
    language: 'en',
    conversationState: delAsk.nextState,
    transactions: SAMPLE_TRANSACTIONS,
  });
  assert.equal(delConfirm.action?.type, 'DELETE_TRANSACTION');
  assert.equal(delConfirm.action?.id, 'TX-1');
});

test('supports Siri-like casual conversation, general queries, voice commands, and casual crop safety', () => {
  // Greetings & jokes & general knowledge must NEVER create a transaction draft
  const hello = processAssistantTurn({ utterance: 'Hello, how are you?', language: 'en' });
  assert.equal(hello.intent, INTENTS.GENERAL_CONVERSATION);
  assert.equal(hello.nextState.draft.active, false);

  const joke = processAssistantTurn({ utterance: 'Tell me a joke', language: 'en' });
  assert.equal(joke.intent, INTENTS.GENERAL_CONVERSATION);
  assert.equal(joke.nextState.draft.active, false);

  const capital = processAssistantTurn({ utterance: 'What is the capital of India?', language: 'en' });
  assert.equal(capital.intent, INTENTS.GENERAL_KNOWLEDGE);
  assert.match(capital.reply, /New Delhi/);
  assert.equal(capital.nextState.draft.active, false);

  const casualCrop = processAssistantTurn({
    utterance: 'Tomatoes need plenty of water in summer',
    language: 'en',
  });
  assert.equal(casualCrop.nextState.draft.active, false);

  // Voice commands: language change, stop speaking, slower speech, repeat
  const langSwitch = processAssistantTurn({ utterance: 'Change language to Hindi', language: 'en' });
  assert.equal(langSwitch.intent, INTENTS.LANGUAGE_CHANGE);
  assert.deepEqual(langSwitch.clientAction, { type: 'SET_LANGUAGE', language: 'hi' });

  const stopCmd = processAssistantTurn({ utterance: 'Stop speaking', language: 'en' });
  assert.equal(stopCmd.intent, INTENTS.STOP_SPEAKING);
  assert.deepEqual(stopCmd.clientAction, { type: 'STOP_SPEAKING' });

  const rateCmd = processAssistantTurn({ utterance: 'Speak more slowly', language: 'en' });
  assert.deepEqual(rateCmd.clientAction, { type: 'SET_TTS_RATE', rate: 0.85 });

  const repeatCmd = processAssistantTurn({
    utterance: 'Repeat your last answer',
    language: 'en',
    conversationHistory: [{ role: 'assistant', text: 'New Delhi is the capital of India.' }],
  });
  assert.equal(repeatCmd.intent, INTENTS.REPEAT_RESPONSE);
  assert.equal(repeatCmd.reply, 'New Delhi is the capital of India.');

  // Memory recap & detailed financial queries (most profitable, transportation, total, follow-up)
  const memoryRes = processAssistantTurn({
    utterance: 'Remind me what we discussed',
    language: 'en',
    conversationHistory: [
      { role: 'user', text: 'What is the capital of India?' },
      { role: 'assistant', text: 'The capital of India is New Delhi.' },
    ],
  });
  assert.match(memoryRes.reply, /New Delhi/);

  const profitableRes = processAssistantTurn({
    utterance: 'What was my most profitable sale?',
    language: 'en',
    transactions: SAMPLE_TRANSACTIONS,
  });
  assert.equal(profitableRes.intent, INTENTS.FINANCIAL_QUERY);
  assert.match(profitableRes.reply, /43,300/);

  const followUpRes = processAssistantTurn({
    utterance: 'How much was that?',
    language: 'en',
    conversationState: profitableRes.nextState,
    transactions: SAMPLE_TRANSACTIONS,
  });
  assert.match(followUpRes.reply, /44,000/);

  const totalRes = processAssistantTurn({
    utterance: 'What is my total earning?',
    language: 'en',
    transactions: SAMPLE_TRANSACTIONS,
  });
  assert.match(totalRes.reply, /67,800/);
});
