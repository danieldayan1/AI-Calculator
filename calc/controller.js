// Pure calculator UI controller: state machine with no DOM access.
// All arithmetic is delegated to calculator.js.
import { calculate } from './calculator.js';

export const MAX_INPUT_DIGITS = 15;
export const MAX_RESULT_CHARACTERS = 15;
export const OPERATOR_DISPLAY_SYMBOLS = Object.freeze({ '+': '+', '-': '−', '*': '×', '/': '÷' });
export const ERROR_DIVIDE_BY_ZERO = 'Cannot divide by zero';
export const ERROR_OVERFLOW = 'Result is too large';
export const ERROR_INVALID = 'Invalid input';

/** Normalize aliases so "=" and "Enter" share one key. */
export function normalizeKey(key) {
  return key === '=' ? 'Enter' : key;
}

/**
 * Map a KeyboardEvent.key to a controller action.
 * @returns {{action: string, value?: string} | null}
 */
export function keyToAction(key) {
  if (/^[0-9]$/.test(key)) return { action: 'digit', value: key };
  if (key === '.') return { action: 'decimal' };
  if (['+', '-', '*', '/'].includes(key)) return { action: 'operator', value: key };
  switch (normalizeKey(key)) {
    case 'Enter': return { action: 'equals' };
    case 'Backspace': return { action: 'backspace' };
    case 'Escape': return { action: 'all-clear' };
    case 'Delete': return { action: 'clear-entry' };
    default: return null;
  }
}

/** Convert a result number to a display-safe string. */
function formatResult(resultNumber) {
  const resultText = String(resultNumber);
  return resultText.length > MAX_RESULT_CHARACTERS
    ? Number(resultNumber).toExponential(8).replace(/\.?0+e/, 'e')
    : resultText;
}

function initialState() {
  return {
    currentInput: '0',     // string being typed / shown ('' = awaiting 2nd operand)
    previousOperand: null, // left operand once an operator is chosen
    operator: null,        // pending operator
    lastOperand: null,     // right operand of last evaluation (repeated =)
    lastOperator: null,    // operator of last evaluation (repeated =)
    justEvaluated: false,  // true right after =; currentInput holds the result
    isError: false,
    errorMessage: '',
    lastExpression: '',    // history text shown after =
  };
}

export function createController() {
  const state = initialState();

  const resetState = () => Object.assign(state, initialState());

  function setError(error) {
    state.isError = true;
    state.errorMessage =
      error instanceof RangeError
        ? (/zero/i.test(error.message) ? ERROR_DIVIDE_BY_ZERO : ERROR_OVERFLOW)
        : ERROR_INVALID;
    state.currentInput = '0';
    state.previousOperand = null;
    state.operator = null;
    state.justEvaluated = false;
    state.lastExpression = '';
  }

  /** Returns the result string, or null after entering the error state. */
  function tryCalculate(operator, leftOperand, rightOperand) {
    try {
      return formatResult(calculate(operator, leftOperand, rightOperand));
    } catch (error) {
      setError(error);
      return null;
    }
  }

  const recoverIfError = () => { if (state.isError) resetState(); };

  function inputDigit(digit) {
    recoverIfError();
    if (state.justEvaluated) {
      state.currentInput = '0';
      state.justEvaluated = false;
      state.lastExpression = '';
    }
    const enteredText = state.currentInput;
    if (enteredText === '' || enteredText === '0') {
      state.currentInput = digit; // no leading zeros
    } else if (enteredText === '-0') {
      state.currentInput = '-' + digit;
    } else if (enteredText.replace(/[-.]/g, '').length < MAX_INPUT_DIGITS) {
      state.currentInput = enteredText + digit;
    }
  }

  function inputDecimal() {
    recoverIfError();
    if (state.justEvaluated || state.currentInput === '') {
      state.currentInput = '0.';
      state.justEvaluated = false;
      state.lastExpression = '';
    } else if (!state.currentInput.includes('.')) {
      state.currentInput += '.';
    }
  }

  function chooseOperator(operatorSymbol) {
    if (state.isError) return;
    if (state.operator && state.currentInput === '') {
      state.operator = operatorSymbol; // replace pending operator
      return;
    }
    if (state.operator) { // chain: 5 + 3 * -> 8 *
      const chainedResult = tryCalculate(state.operator, state.previousOperand, state.currentInput);
      if (chainedResult === null) return;
      state.previousOperand = chainedResult;
    } else {
      state.previousOperand = state.currentInput; // also continues from a result
    }
    state.operator = operatorSymbol;
    state.currentInput = '';
    state.justEvaluated = false;
    state.lastExpression = '';
  }

  function pressEquals() {
    if (state.isError) return;
    let operatorSymbol;
    let leftOperand;
    let rightOperand;
    if (state.operator && state.currentInput !== '') {
      operatorSymbol = state.operator;
      leftOperand = state.previousOperand;
      rightOperand = state.currentInput;
    } else if (!state.operator && state.justEvaluated && state.lastOperator) {
      operatorSymbol = state.lastOperator; // repeat last operation
      leftOperand = state.currentInput;
      rightOperand = state.lastOperand;
    } else {
      return; // incomplete expression: no-op
    }
    const expression =
      `${leftOperand} ${OPERATOR_DISPLAY_SYMBOLS[operatorSymbol]} ${rightOperand} =`;
    const resultText = tryCalculate(operatorSymbol, leftOperand, rightOperand);
    if (resultText === null) return;
    state.lastOperator = operatorSymbol;
    state.lastOperand = rightOperand;
    state.lastExpression = expression;
    state.currentInput = resultText;
    state.previousOperand = null;
    state.operator = null;
    state.justEvaluated = true;
  }

  function toggleSign() {
    if (state.isError) return;
    const enteredText = state.currentInput;
    if (enteredText === '') {
      if (!state.operator) state.currentInput = '0';
      return;
    }
    if (Number(enteredText) === 0 && !enteredText.includes('.')) {
      state.currentInput = '0';
      return;
    }
    state.currentInput = enteredText.startsWith('-') ? enteredText.slice(1) : '-' + enteredText;
  }

  function backspace() {
    if (state.isError || state.justEvaluated || state.currentInput === '') return;
    const remainingText = state.currentInput.slice(0, -1);
    state.currentInput =
      remainingText === '' || remainingText === '-' || remainingText === '-0' ? '0' : remainingText;
  }

  function clearEntry() {
    if (state.isError || state.justEvaluated) {
      resetState();
      return;
    }
    state.currentInput = '0';
  }

  const actionHandlers = {
    digit: inputDigit,
    decimal: inputDecimal,
    operator: chooseOperator,
    equals: pressEquals,
    sign: toggleSign,
    backspace,
    'clear-entry': clearEntry,
    'all-clear': resetState,
  };

  /** Apply an action. Returns true if the action is known. */
  function press(action, value) {
    const handler = actionHandlers[action];
    if (!handler) return false;
    handler(value);
    return true;
  }

  /** Derive what should be displayed. */
  function getView() {
    let main;
    let history = '';
    if (state.isError) {
      main = state.errorMessage;
    } else if (state.operator) {
      main = state.currentInput === '' ? state.previousOperand : state.currentInput;
      history = `${state.previousOperand} ${OPERATOR_DISPLAY_SYMBOLS[state.operator]}`;
    } else {
      main = state.currentInput;
      if (state.justEvaluated) history = state.lastExpression;
    }
    return {
      main,
      history,
      isError: state.isError,
      isLong: !state.isError && main.length > 11,
      isLonger: !state.isError && main.length > 15,
    };
  }

  return { press, getView, getState: () => ({ ...state }) };
}
