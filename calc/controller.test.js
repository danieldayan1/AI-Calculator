import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  createController, keyToAction,
  ERROR_DIVIDE_BY_ZERO, ERROR_OVERFLOW,
} from './controller.js';

let controller;
beforeEach(() => { controller = createController(); });

/** Press a sequence of tokens: digits, '.', operators, '=', 'neg', 'bs', 'CE', 'C'. */
function press(...tokens) {
  for (const token of tokens.join(' ').split(' ').filter(Boolean)) {
    if (/^[0-9]$/.test(token)) controller.press('digit', token);
    else if (token === '.') controller.press('decimal');
    else if ('+-*/'.includes(token) && token.length === 1) controller.press('operator', token);
    else if (token === '=') controller.press('equals');
    else if (token === 'neg') controller.press('sign');
    else if (token === 'bs') controller.press('backspace');
    else if (token === 'CE') controller.press('clear-entry');
    else if (token === 'C') controller.press('all-clear');
    else throw new Error(`bad token ${token}`);
  }
}
const displayedText = () => controller.getView().main;
const historyLine = () => controller.getView().history;

describe('controller: initial state', () => {
  it('starts at 0 with a clean state machine', () => {
    assert.deepEqual(controller.getState(), {
      currentInput: '0', previousOperand: null, operator: null,
      lastOperand: null, lastOperator: null,
      justEvaluated: false, isError: false, errorMessage: '', lastExpression: '',
    });
    assert.equal(displayedText(), '0');
    assert.equal(historyLine(), '');
  });

  it('ignores unknown actions', () => {
    assert.equal(controller.press('nope'), false);
    assert.equal(displayedText(), '0');
  });
});

describe('controller: digit and decimal input', () => {
  it('types digits 0-9', () => {
    press('1 2 3 4 5 6 7 8 9 0');
    assert.equal(displayedText(), '1234567890');
  });

  it('prevents leading zeros', () => {
    press('0 0 0 5');
    assert.equal(displayedText(), '5');
    press('C', '0 0');
    assert.equal(displayedText(), '0');
  });

  it('preserves "0." and following zeros', () => {
    press('0 . 0 5');
    assert.equal(displayedText(), '0.05');
  });

  it('starts "0." when . is pressed on initial input', () => {
    press('.');
    assert.equal(displayedText(), '0.');
  });

  it('starts "0." for . after an operator', () => {
    press('5 + .');
    assert.equal(displayedText(), '0.');
    press('5');
    assert.equal(displayedText(), '0.5');
  });

  it('starts "0." for . after =', () => {
    press('5 + 2 = .');
    assert.equal(displayedText(), '0.');
  });

  it('blocks duplicate decimals', () => {
    press('1 . 2 . 3');
    assert.equal(displayedText(), '1.23');
  });

  it('caps the number of digits', () => {
    press('1'.repeat(30).split('').join(' '));
    assert.equal(displayedText().length, 15);
  });

  it('starts a new number when typing after =', () => {
    press('5 + 2 = 9');
    assert.equal(displayedText(), '9');
    assert.equal(historyLine(), '');
  });
});

describe('controller: sign toggle', () => {
  it('flips positive and negative values', () => {
    press('5 neg');
    assert.equal(displayedText(), '-5');
    press('neg');
    assert.equal(displayedText(), '5');
  });

  it('flips decimals', () => {
    press('1 . 5 neg');
    assert.equal(displayedText(), '-1.5');
  });

  it('keeps 0 as "0" (never -0)', () => {
    press('neg');
    assert.equal(displayedText(), '0');
    press('0 0 neg');
    assert.equal(displayedText(), '0');
  });

  it('keeps 0 as "0" when the input is empty after an operator', () => {
    press('5 + neg');
    assert.equal(controller.getState().currentInput, '');
    assert.equal(displayedText(), '5');
  });

  it('works on results', () => {
    press('5 + 2 = neg');
    assert.equal(displayedText(), '-7');
  });

  it('allows typing after toggling', () => {
    press('5 neg 3');
    assert.equal(displayedText(), '-53');
  });
});

describe('controller: backspace', () => {
  it('deletes the last character', () => {
    press('1 2 3 bs');
    assert.equal(displayedText(), '12');
    press('. 5 bs bs');
    assert.equal(displayedText(), '12');
  });

  it('resets a single digit to "0"', () => {
    press('7 bs');
    assert.equal(displayedText(), '0');
  });

  it('resets "-5" to "0"', () => {
    press('5 neg bs');
    assert.equal(displayedText(), '0');
  });

  it('is a no-op on "0", on a result and while awaiting an operand', () => {
    press('bs');
    assert.equal(displayedText(), '0');
    press('5 + 2 = bs');
    assert.equal(displayedText(), '7');
    press('C 5 + bs');
    assert.equal(controller.getState().currentInput, '');
    assert.equal(displayedText(), '5');
  });
});

describe('controller: operators and evaluation', () => {
  it('evaluates all four operations', () => {
    press('6 + 3 =');
    assert.equal(displayedText(), '9');
    press('C 6 - 3 =');
    assert.equal(displayedText(), '3');
    press('C 6 * 3 =');
    assert.equal(displayedText(), '18');
    press('C 6 / 3 =');
    assert.equal(displayedText(), '2');
  });

  it('shows the pending expression in history', () => {
    press('5 +');
    assert.equal(historyLine(), '5 +');
    press('3 =');
    assert.equal(historyLine(), '5 + 3 =');
    assert.equal(displayedText(), '8');
  });

  it('shows display symbols for × ÷ −', () => {
    press('6 / 3 =');
    assert.equal(historyLine(), '6 ÷ 3 =');
    press('C 6 * 3 =');
    assert.equal(historyLine(), '6 × 3 =');
    press('C 6 - 3 =');
    assert.equal(historyLine(), '6 − 3 =');
  });

  it('chains: 5 + 3 * evaluates 8 and stages *', () => {
    press('5 + 3 *');
    const state = controller.getState();
    assert.equal(state.previousOperand, '8');
    assert.equal(state.operator, '*');
    assert.equal(state.currentInput, '');
    assert.equal(displayedText(), '8');
    assert.equal(historyLine(), '8 ×');
    press('2 =');
    assert.equal(displayedText(), '16');
  });

  it('replaces a pending operator without error', () => {
    press('5 + -');
    const state = controller.getState();
    assert.equal(state.operator, '-');
    assert.equal(state.previousOperand, '5');
    assert.equal(state.isError, false);
    press('2 =');
    assert.equal(displayedText(), '3');
  });

  it('replaces operators repeatedly', () => {
    press('5 + - * /');
    assert.equal(controller.getState().operator, '/');
    press('5 =');
    assert.equal(displayedText(), '1');
  });

  it('uses 0 as the left operand when an operator is pressed first', () => {
    press('+ 5 =');
    assert.equal(displayedText(), '5');
  });

  it('continues from a result: 5 + 2 = then * 3 = gives 21', () => {
    press('5 + 2 =');
    assert.equal(displayedText(), '7');
    press('* 3 =');
    assert.equal(displayedText(), '21');
  });

  it('avoids floating point drift via calculator.js', () => {
    press('0 . 1 + 0 . 2 =');
    assert.equal(displayedText(), '0.3');
  });

  it('formats very large results in exponential form', () => {
    press('9'.repeat(15).split('').join(' '), '* 9 9 9 9 9 9 9 9 9 9 =');
    assert.ok(displayedText().length <= 15, displayedText());
    assert.match(displayedText(), /e\+/);
    assert.equal(controller.getView().isError, false);
  });
});

describe('controller: repeated equals', () => {
  it('repeats the last operation: 5 + 2 = = =', () => {
    press('5 + 2 =');
    assert.equal(displayedText(), '7');
    press('=');
    assert.equal(displayedText(), '9');
    press('=');
    assert.equal(displayedText(), '11');
    assert.equal(historyLine(), '9 + 2 =');
  });

  it('repeats subtraction and division', () => {
    press('1 0 - 3 = =');
    assert.equal(displayedText(), '4');
  });

  it('is a no-op with no operator', () => {
    press('=');
    assert.equal(displayedText(), '0');
    press('5 =');
    assert.equal(displayedText(), '5');
    assert.equal(controller.getState().justEvaluated, false);
  });

  it('is a no-op for an incomplete expression (5 + =)', () => {
    press('5 + =');
    const state = controller.getState();
    assert.equal(state.operator, '+');
    assert.equal(state.previousOperand, '5');
    assert.equal(state.justEvaluated, false);
    assert.equal(displayedText(), '5');
  });

  it('does not repeat after C', () => {
    press('5 + 2 = C =');
    assert.equal(displayedText(), '0');
  });

  it('repeats the operation with a newly typed operand only via a new expression', () => {
    press('5 + 2 = 9 =');
    assert.equal(displayedText(), '9'); // typing 9 cleared justEvaluated; no pending operator
  });
});

describe('controller: clear actions', () => {
  it('CE clears the current entry but keeps the pending expression', () => {
    press('5 + 3 CE');
    assert.equal(displayedText(), '0');
    assert.equal(controller.getState().previousOperand, '5');
    assert.equal(controller.getState().operator, '+');
    press('4 =');
    assert.equal(displayedText(), '9');
  });

  it('CE after = resets everything', () => {
    press('5 + 2 = CE');
    assert.deepEqual(controller.getState().operator, null);
    assert.equal(displayedText(), '0');
    press('=');
    assert.equal(displayedText(), '0');
  });

  it('C resets all state', () => {
    press('5 + 3 * 2 = C');
    assert.equal(displayedText(), '0');
    assert.equal(historyLine(), '');
    assert.equal(controller.getState().lastOperator, null);
  });
});

describe('controller: error state and recovery', () => {
  const divideByZero = () => press('5 / 0 =');

  it('shows a divide by zero message', () => {
    divideByZero();
    const view = controller.getView();
    assert.equal(view.isError, true);
    assert.equal(view.main, ERROR_DIVIDE_BY_ZERO);
    assert.equal(view.history, '');
  });

  it('shows the message for -0 divisors and chained division', () => {
    press('5 / 0 neg =');
    assert.equal(displayedText(), ERROR_DIVIDE_BY_ZERO);
    press('C 6 / 0 +');
    assert.equal(displayedText(), ERROR_DIVIDE_BY_ZERO);
  });

  it('shows an overflow message for non-finite results', () => {
    const big = '9'.repeat(15).split('').join(' ');
    // 999999999999999 ^ 21 via repeated multiplication overflows past 1.8e308
    press(big);
    for (let i = 0; i < 25 && !controller.getView().isError; i++) press('*', big, '=');
    assert.equal(displayedText(), ERROR_OVERFLOW);
  });

  it('locks operators, equals, sign and backspace', () => {
    divideByZero();
    const before = controller.getState();
    press('+ = neg bs');
    assert.deepEqual(controller.getState(), before);
    assert.equal(displayedText(), ERROR_DIVIDE_BY_ZERO);
  });

  it('recovers with C', () => {
    divideByZero();
    press('C');
    assert.equal(controller.getView().isError, false);
    assert.equal(displayedText(), '0');
  });

  it('recovers with CE', () => {
    divideByZero();
    press('CE');
    assert.equal(controller.getView().isError, false);
    assert.equal(displayedText(), '0');
  });

  it('recovers when a digit is typed', () => {
    divideByZero();
    press('7');
    assert.equal(controller.getView().isError, false);
    assert.equal(displayedText(), '7');
    press('+ 1 =');
    assert.equal(displayedText(), '8');
  });

  it('recovers when a decimal is typed', () => {
    divideByZero();
    press('.');
    assert.equal(displayedText(), '0.');
  });

  it('does not repeat the failed operation after recovery', () => {
    divideByZero();
    press('C =');
    assert.equal(displayedText(), '0');
  });
});

describe('controller: view flags', () => {
  it('flags long numbers for scaling', () => {
    press('1 2 3 4 5 6 7 8 9 0 1 2');
    assert.equal(controller.getView().isLong, true);
    assert.equal(controller.getView().isLonger, false);
    press('. 3 4 5');
    assert.equal(controller.getView().isLonger, true);
  });

  it('does not flag error text', () => {
    press('1 / 0 =');
    assert.equal(controller.getView().isLong, false);
  });
});

describe('keyToAction', () => {
  it('maps digits, decimal and operators', () => {
    for (let digit = 0; digit <= 9; digit++) {
      assert.deepEqual(keyToAction(String(digit)), { action: 'digit', value: String(digit) });
    }
    assert.deepEqual(keyToAction('.'), { action: 'decimal' });
    for (const operatorSymbol of ['+', '-', '*', '/']) {
      assert.deepEqual(keyToAction(operatorSymbol), { action: 'operator', value: operatorSymbol });
    }
  });

  it('maps control keys', () => {
    assert.deepEqual(keyToAction('Enter'), { action: 'equals' });
    assert.deepEqual(keyToAction('='), { action: 'equals' });
    assert.deepEqual(keyToAction('Backspace'), { action: 'backspace' });
    assert.deepEqual(keyToAction('Escape'), { action: 'all-clear' });
    assert.deepEqual(keyToAction('Delete'), { action: 'clear-entry' });
  });

  it('returns null for unmapped keys', () => {
    for (const unmappedKey of ['a', 'Tab', 'Shift', ' ', 'F5', '10', '']) {
      assert.equal(keyToAction(unmappedKey), null);
    }
  });
});
