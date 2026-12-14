import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { add, subtract, multiply, divide, calculate, SUPPORTED_OPERATORS } from './calculator.js';

const isPositiveZero = (value) => Object.is(value, 0);

describe('calculator: happy paths', () => {
  it('adds', () => {
    assert.equal(add(2, 3), 5);
    assert.equal(add(-2, -3), -5);
    assert.equal(add(-2, 5), 3);
    assert.equal(add(1.5, 2.25), 3.75);
  });

  it('subtracts', () => {
    assert.equal(subtract(5, 3), 2);
    assert.equal(subtract(3, 5), -2);
    assert.equal(subtract(-3, -5), 2);
    assert.equal(subtract(2.5, 0.5), 2);
  });

  it('multiplies', () => {
    assert.equal(multiply(4, 5), 20);
    assert.equal(multiply(-4, 5), -20);
    assert.equal(multiply(-4, -5), 20);
    assert.equal(multiply(1.5, 2), 3);
  });

  it('divides', () => {
    assert.equal(divide(10, 4), 2.5);
    assert.equal(divide(-10, 4), -2.5);
    assert.equal(divide(-10, -5), 2);
    assert.equal(divide(1, 3), 0.333333333333333);
  });

  it('supports chaining of results', () => {
    const result = divide(multiply(add(2, 3), 4), subtract(10, 5)); // (5*4)/5
    assert.equal(result, 4);
  });

  it('is deterministic', () => {
    assert.equal(add(0.1, 0.2), add(0.1, 0.2));
  });
});

describe('calculator: identity, boundaries and precision', () => {
  it('handles zero identities', () => {
    assert.equal(add(7, 0), 7);
    assert.equal(subtract(7, 0), 7);
    assert.equal(multiply(7, 0), 0);
    assert.equal(multiply(7, 1), 7);
    assert.equal(divide(7, 1), 7);
    assert.equal(divide(0, 7), 0);
  });

  it('treats -0 operands like 0', () => {
    assert.equal(add(-0, 5), 5);
    assert.equal(subtract(5, -0), 5);
  });

  it('handles safe-integer boundaries', () => {
    assert.equal(add(Number.MAX_SAFE_INTEGER, 0), Number.MAX_SAFE_INTEGER);
    assert.equal(subtract(Number.MIN_SAFE_INTEGER, 0), Number.MIN_SAFE_INTEGER);
    assert.equal(multiply(Number.MAX_SAFE_INTEGER, 1), Number.MAX_SAFE_INTEGER);
    assert.equal(subtract(Number.MAX_SAFE_INTEGER, 1), Number.MAX_SAFE_INTEGER - 1);
    assert.equal(add(1e15, 1), 1000000000000001);
  });

  it('handles very small decimals', () => {
    assert.equal(add(1e-10, 2e-10), 3e-10);
    assert.equal(multiply(1e-8, 1e-8), 1e-16);
  });

  it('removes floating-point drift', () => {
    assert.equal(add(0.1, 0.2), 0.3);
    assert.equal(subtract(0.3, 0.1), 0.2);
    assert.equal(multiply(0.1, 3), 0.3);
    assert.equal(divide(0.3, 0.1), 3);
  });

  it('throws RangeError when a result overflows', () => {
    assert.throws(() => multiply(1e308, 10), RangeError);
    assert.throws(() => add(Number.MAX_VALUE, Number.MAX_VALUE), RangeError);
  });
});

describe('calculator: -0 normalization', () => {
  it('never returns -0', () => {
    assert.ok(isPositiveZero(multiply(-0, 5)));
    assert.ok(isPositiveZero(multiply(-1, 0)));
    assert.ok(isPositiveZero(add(-0, -0)));
    assert.ok(isPositiveZero(subtract(-0, 0)));
    assert.ok(isPositiveZero(divide(-0, 5)));
    assert.ok(isPositiveZero(divide(0, -5)));
    assert.ok(isPositiveZero(multiply(-1e-200, 1e-200))); // underflow
  });
});

describe('calculator: division by zero', () => {
  it('throws a descriptive RangeError for 0 and -0', () => {
    for (const zero of [0, -0, '0', '-0']) {
      assert.throws(() => divide(1, zero), (error) => error instanceof RangeError && /zero/i.test(error.message));
    }
    assert.throws(() => divide(0, 0), RangeError);
  });
});

describe('calculator: invalid operands', () => {
  const invalid = [
    ['NaN', NaN], ['Infinity', Infinity], ['-Infinity', -Infinity],
    ['null', null], ['undefined', undefined],
    ['object', {}], ['array', []], ['array [1]', [1]],
    ['true', true], ['false', false], ['bigint', 5n], ['symbol', Symbol('x')],
    ['function', () => 1],
    ['empty string', ''], ['whitespace string', '   '], ['tab/newline', '\t\n'],
    ['letters', 'abc'], ['mixed', '12abc'], ['hex', '0x10'], ['"Infinity"', 'Infinity'],
    ['"NaN"', 'NaN'], ['thousands sep', '1,000'], ['lone dot', '.'], ['double dot', '1.2.3'],
    ['double sign', '--1'], ['binary', '0b11'],
  ];
  const ops = { add, subtract, multiply, divide };

  for (const [opName, fn] of Object.entries(ops)) {
    for (const [label, value] of invalid) {
      it(`${opName} rejects ${label} as first and second operand`, () => {
        assert.throws(() => fn(value, 1), TypeError);
        assert.throws(() => fn(1, value), TypeError);
      });
    }
  }

  it('does not coerce null or "" to 0', () => {
    assert.throws(() => add(null, 5), TypeError);
    assert.throws(() => add('', 5), TypeError);
    assert.throws(() => divide(5, null), TypeError); // must be TypeError, not RangeError
    assert.throws(() => divide(5, ''), TypeError);
  });

  it('uses descriptive messages', () => {
    assert.throws(() => add(null, 1), /first operand.*null/i);
    assert.throws(() => add(1, 'abc'), /second operand.*"abc"/i);
  });

  it('validates operands before dividing by zero', () => {
    assert.throws(() => divide('abc', 0), TypeError);
  });
});

describe('calculator: numeric strings', () => {
  it('accepts and trims decimal strings', () => {
    assert.equal(add('1.5', ' 2 '), 3.5);
    assert.equal(multiply('1e3', '-2'), -2000);
    assert.equal(subtract('.5', '5.'), -4.5);
    assert.equal(add('+3', '-3'), 0);
  });
});

describe('calculate()', () => {
  it('dispatches to each operation', () => {
    assert.equal(calculate('+', 1, 2), 3);
    assert.equal(calculate('-', 1, 2), -1);
    assert.equal(calculate('*', 3, 2), 6);
    assert.equal(calculate('/', 6, 2), 3);
  });

  it('exposes supported operators', () => {
    assert.deepEqual([...SUPPORTED_OPERATORS].sort(), ['*', '+', '-', '/']);
  });

  it('throws for unknown or non-string operators', () => {
    for (const operator of ['%', '^', 'x', '', ' + ', null, undefined, 1, {}, 'toString', '__proto__', 'constructor']) {
      assert.throws(() => calculate(operator, 1, 2), TypeError, `op: ${String(operator)}`);
    }
  });

  it('propagates operand and range errors', () => {
    assert.throws(() => calculate('/', 1, 0), RangeError);
    assert.throws(() => calculate('+', null, 1), TypeError);
  });
});
