/**
 * Calculator module: add, subtract, multiply, divide and calculate().
 *
 * Input policy:
 *  - Accepted: finite numbers, and strings holding a plain decimal number
 *    (optional sign, digits, optional fraction, optional exponent), e.g.
 *    "12", " -3.5 ", "1e3". Surrounding whitespace is trimmed.
 *  - Rejected with TypeError: NaN, +/-Infinity, null, undefined, booleans,
 *    objects, empty/whitespace-only strings, and non-decimal strings
 *    (hex, "Infinity", "1,000", ...). Nothing is silently coerced.
 *
 * Precision policy:
 *  - Non-integer results are rounded to 15 significant digits, which removes
 *    binary floating-point drift (0.1 + 0.2 -> 0.3).
 *  - Integer results are returned untouched so large integers keep full
 *    double precision.
 *  - -0 is always normalized to 0.
 *  - A result that overflows to +/-Infinity throws RangeError.
 */

const SIGNIFICANT_DIGITS = 15;

// Strict decimal literal: no hex, no "Infinity", no bare ".", no separators.
const DECIMAL_PATTERN = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/;

/** Describe a value for error messages without throwing. */
function describeValue(value) {
  return typeof value === 'string' ? JSON.stringify(value) : String(value);
}

/**
 * Validate and convert an operand to a finite number (with -0 -> 0).
 * @param {unknown} value
 * @param {string} operandLabel Operand label used in error messages.
 * @returns {number}
 * @throws {TypeError}
 */
function toNumber(value, operandLabel = 'operand') {
  let parsedNumber;

  if (typeof value === 'number') {
    parsedNumber = value;
  } else if (typeof value === 'string') {
    const trimmedText = value.trim();
    if (!DECIMAL_PATTERN.test(trimmedText)) {
      throw new TypeError(
        `Invalid ${operandLabel}: ${describeValue(value)} is not a numeric string.`
      );
    }
    parsedNumber = Number(trimmedText);
  } else {
    throw new TypeError(
      `Invalid ${operandLabel}: expected a number or numeric string, got ${
        value === null ? 'null' : typeof value
      }.`
    );
  }

  if (!Number.isFinite(parsedNumber)) {
    throw new TypeError(`Invalid ${operandLabel}: ${describeValue(value)} is not a finite number.`);
  }
  return parsedNumber === 0 ? 0 : parsedNumber; // normalize -0
}

/**
 * Remove floating-point drift and guard against overflow.
 * @param {number} rawResult
 * @returns {number}
 * @throws {RangeError} if the result is not finite.
 */
function normalizeResult(rawResult) {
  if (!Number.isFinite(rawResult)) {
    throw new RangeError('Result is out of range (overflow).');
  }
  const roundedResult = Number.isInteger(rawResult)
    ? rawResult
    : Number(rawResult.toPrecision(SIGNIFICANT_DIGITS));
  return roundedResult === 0 ? 0 : roundedResult; // normalize -0 (incl. underflow)
}

/** @returns {number} leftOperand + rightOperand */
export function add(leftOperand, rightOperand) {
  return normalizeResult(
    toNumber(leftOperand, 'first operand') + toNumber(rightOperand, 'second operand')
  );
}

/** @returns {number} leftOperand - rightOperand */
export function subtract(leftOperand, rightOperand) {
  return normalizeResult(
    toNumber(leftOperand, 'first operand') - toNumber(rightOperand, 'second operand')
  );
}

/** @returns {number} leftOperand * rightOperand */
export function multiply(leftOperand, rightOperand) {
  return normalizeResult(
    toNumber(leftOperand, 'first operand') * toNumber(rightOperand, 'second operand')
  );
}

/**
 * @returns {number} dividend / divisor
 * @throws {RangeError} if divisor is 0 or -0.
 */
export function divide(dividend, divisor) {
  const dividendNumber = toNumber(dividend, 'first operand');
  const divisorNumber = toNumber(divisor, 'second operand');
  if (divisorNumber === 0) {
    throw new RangeError('Division by zero is not allowed.');
  }
  return normalizeResult(dividendNumber / divisorNumber);
}

const OPERATION_BY_SYMBOL = Object.freeze({
  '+': add,
  '-': subtract,
  '*': multiply,
  '/': divide,
});

/** Supported operator symbols. */
export const SUPPORTED_OPERATORS = Object.freeze(Object.keys(OPERATION_BY_SYMBOL));

/**
 * Unified entry point.
 * @param {'+'|'-'|'*'|'/'} operator
 * @param {number|string} leftOperand
 * @param {number|string} rightOperand
 * @returns {number}
 * @throws {TypeError} unknown operator or invalid operand.
 * @throws {RangeError} division by zero or overflow.
 */
export function calculate(operator, leftOperand, rightOperand) {
  if (typeof operator !== 'string' || !Object.hasOwn(OPERATION_BY_SYMBOL, operator)) {
    throw new TypeError(
      `Unsupported operation: ${describeValue(operator)}. Use one of: ${SUPPORTED_OPERATORS.join(' ')}`
    );
  }
  return OPERATION_BY_SYMBOL[operator](leftOperand, rightOperand);
}
