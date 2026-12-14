import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { mountCalculator } from './app.js';

// ---- Minimal stub DOM ------------------------------------------------------
function createClassList() {
  const classNames = new Set();
  return {
    add: (className) => classNames.add(className),
    remove: (className) => classNames.delete(className),
    toggle: (className, force) => {
      const shouldHaveClass = force ?? !classNames.has(className);
      if (shouldHaveClass) classNames.add(className); else classNames.delete(className);
      return shouldHaveClass;
    },
    contains: (className) => classNames.has(className),
  };
}

function createButton(dataset) {
  const buttonElement = { dataset, classList: createClassList() };
  buttonElement.closest = (selector) => (selector === 'button[data-action]' ? buttonElement : null);
  return buttonElement;
}

const BUTTON_DEFINITIONS = [
  ...'0123456789'.split('').map((digit) => ({ action: 'digit', value: digit, key: digit })),
  { action: 'decimal', key: '.' },
  { action: 'operator', value: '+', key: '+' },
  { action: 'operator', value: '-', key: '-' },
  { action: 'operator', value: '*', key: '*' },
  { action: 'operator', value: '/', key: '/' },
  { action: 'equals', key: 'Enter' },
  { action: 'backspace', key: 'Backspace' },
  { action: 'all-clear', key: 'Escape' },
  { action: 'clear-entry', key: 'Delete' },
  { action: 'sign' }, // no keyboard shortcut
];

function createStubDocument() {
  const documentListeners = {};
  const keypadListeners = {};
  const historyElement = { textContent: '', classList: createClassList() };
  const resultElement = { textContent: '', classList: createClassList() };
  const buttons = BUTTON_DEFINITIONS.map(({ action, value, key }) => {
    const dataset = { action };
    if (value !== undefined) dataset.value = value;
    if (key !== undefined) dataset.key = key;
    return createButton(dataset);
  });
  const keypadElement = { addEventListener: (type, listener) => { keypadListeners[type] = listener; } };

  const documentRoot = {
    getElementById: (id) => ({ history: historyElement, result: resultElement })[id],
    querySelector: (selector) => (selector === '.keys' ? keypadElement : null),
    querySelectorAll: (selector) =>
      (selector === '.key[data-key]'
        ? buttons.filter((button) => button.dataset.key !== undefined)
        : []),
    addEventListener: (type, listener) => { documentListeners[type] = listener; },
  };

  const findButton = (action, value) =>
    buttons.find((button) => button.dataset.action === action && button.dataset.value === value);

  return {
    doc: documentRoot,
    history: historyElement,
    result: resultElement,
    buttons,
    click: (action, value) => keypadListeners.click({ target: findButton(action, value) }),
    clickOutside: () => keypadListeners.click({ target: { closest: () => null } }),
    keydown: (key, extra = {}) => {
      const event = { key, repeat: false, ctrlKey: false, metaKey: false, altKey: false, ...extra };
      event.defaultPrevented = false;
      event.preventDefault = () => { event.defaultPrevented = true; };
      documentListeners.keydown(event);
      return event;
    },
    keyup: (key) => documentListeners.keyup({ key }),
    buttonForKey: (key) => buttons.find((button) => button.dataset.key === key),
  };
}

// Click and keyboard sequences that must be equivalent.
const CLICK_FOR = {
  '0': ['digit', '0'], '1': ['digit', '1'], '2': ['digit', '2'], '3': ['digit', '3'],
  '4': ['digit', '4'], '5': ['digit', '5'], '6': ['digit', '6'], '7': ['digit', '7'],
  '8': ['digit', '8'], '9': ['digit', '9'],
  '.': ['decimal'], '+': ['operator', '+'], '-': ['operator', '-'],
  '*': ['operator', '*'], '/': ['operator', '/'],
  Enter: ['equals'], '=': ['equals'], Backspace: ['backspace'],
  Escape: ['all-clear'], Delete: ['clear-entry'],
};

let stubDom;
beforeEach(() => {
  stubDom = createStubDocument();
  mountCalculator(stubDom.doc);
});

describe('app: initial render', () => {
  it('shows 0 and an empty history', () => {
    assert.equal(stubDom.result.textContent, '0');
    assert.equal(stubDom.history.textContent, '');
  });
});

describe('app: click handling', () => {
  it('updates the display from button clicks', () => {
    stubDom.click('digit', '5');
    stubDom.click('operator', '+');
    assert.equal(stubDom.history.textContent, '5 +');
    stubDom.click('digit', '3');
    stubDom.click('equals');
    assert.equal(stubDom.result.textContent, '8');
    assert.equal(stubDom.history.textContent, '5 + 3 =');
  });

  it('handles sign and ignores clicks that are not on a button', () => {
    stubDom.click('digit', '4');
    stubDom.click('sign');
    assert.equal(stubDom.result.textContent, '-4');
    stubDom.clickOutside();
    assert.equal(stubDom.result.textContent, '-4');
  });
});

describe('app: keyboard parity with clicks', () => {
  for (const [key, [action, value]] of Object.entries(CLICK_FOR)) {
    it(`key "${key}" matches button ${action}${value ? ` ${value}` : ''}`, () => {
      // Shared prefix so every action has meaningful state to act on.
      const prefix = [['digit', '1'], ['digit', '2'], ['operator', '+'], ['digit', '3']];

      const viaClicks = createStubDocument();
      mountCalculator(viaClicks.doc);
      for (const [prefixAction, prefixValue] of prefix) viaClicks.click(prefixAction, prefixValue);
      viaClicks.click(action, value);

      const viaKeys = createStubDocument();
      mountCalculator(viaKeys.doc);
      for (const [prefixAction, prefixValue] of prefix) viaKeys.click(prefixAction, prefixValue);
      viaKeys.keydown(key);

      assert.equal(viaKeys.result.textContent, viaClicks.result.textContent);
      assert.equal(viaKeys.history.textContent, viaClicks.history.textContent);
    });
  }

  it('Enter and = both evaluate', () => {
    for (const key of ['2', '+', '3', 'Enter']) stubDom.keydown(key);
    assert.equal(stubDom.result.textContent, '5');
    stubDom.keydown('C'); // unmapped: ignored
    stubDom.keydown('Escape');
    for (const key of ['2', '+', '3', '=']) stubDom.keydown(key);
    assert.equal(stubDom.result.textContent, '5');
  });

  it('supports a full keyboard session', () => {
    for (const key of ['5', '+', '2', '=', '=', '=']) stubDom.keydown(key);
    assert.equal(stubDom.result.textContent, '11');
    stubDom.keydown('Backspace'); // no-op on result
    assert.equal(stubDom.result.textContent, '11');
    stubDom.keydown('Delete');
    assert.equal(stubDom.result.textContent, '0');
    for (const key of ['9', '9', 'Backspace']) stubDom.keydown(key);
    assert.equal(stubDom.result.textContent, '9');
    stubDom.keydown('Escape');
    assert.equal(stubDom.result.textContent, '0');
  });
});

describe('app: keyboard event handling', () => {
  it('prevents the default action for mapped keys only', () => {
    for (const key of ['1', '.', '+', '-', '*', '/', 'Enter', '=', 'Backspace', 'Escape', 'Delete']) {
      assert.equal(stubDom.keydown(key).defaultPrevented, true, key);
    }
    for (const key of ['a', 'Tab', ' ']) {
      assert.equal(stubDom.keydown(key).defaultPrevented, false, key);
    }
  });

  it('ignores keys pressed with modifier keys', () => {
    stubDom.keydown('5');
    for (const mod of ['ctrlKey', 'metaKey', 'altKey']) {
      const event = stubDom.keydown('7', { [mod]: true });
      assert.equal(event.defaultPrevented, false);
    }
    assert.equal(stubDom.result.textContent, '5');
  });

  it('ignores auto-repeat except for Backspace', () => {
    stubDom.keydown('1');
    stubDom.keydown('1', { repeat: true });
    assert.equal(stubDom.result.textContent, '1');
    stubDom.keydown('2');
    stubDom.keydown('3');
    stubDom.keydown('Backspace', { repeat: true });
    stubDom.keydown('Backspace', { repeat: true });
    assert.equal(stubDom.result.textContent, '1');
  });

  it('adds and removes the active class for visual feedback', () => {
    const button = stubDom.buttonForKey('7');
    stubDom.keydown('7');
    assert.equal(button.classList.contains('is-active'), true);
    stubDom.keyup('7');
    assert.equal(button.classList.contains('is-active'), false);
  });

  it('maps "=" feedback to the Enter button', () => {
    const enter = stubDom.buttonForKey('Enter');
    stubDom.keydown('=');
    assert.equal(enter.classList.contains('is-active'), true);
    stubDom.keyup('=');
    assert.equal(enter.classList.contains('is-active'), false);
  });

  it('keyup for unmapped keys is harmless', () => {
    assert.doesNotThrow(() => stubDom.keyup('a'));
  });
});

describe('app: error display and accessibility updates', () => {
  it('shows an error message and styles it', () => {
    for (const key of ['5', '/', '0', 'Enter']) stubDom.keydown(key);
    assert.equal(stubDom.result.textContent, 'Cannot divide by zero');
    assert.equal(stubDom.result.classList.contains('is-error'), true);
    assert.equal(stubDom.history.textContent, '');
  });

  it('recovers via C, CE and digits, clearing error styling', () => {
    for (const recovery of ['Escape', 'Delete', '4']) {
      for (const key of ['5', '/', '0', 'Enter']) stubDom.keydown(key);
      assert.equal(stubDom.result.classList.contains('is-error'), true);
      stubDom.keydown(recovery);
      assert.equal(stubDom.result.classList.contains('is-error'), false, recovery);
      assert.equal(stubDom.result.textContent, recovery === '4' ? '4' : '0');
      stubDom.keydown('Escape');
    }
  });

  it('toggles long-number classes', () => {
    for (const key of '123456789012') stubDom.keydown(key);
    assert.equal(stubDom.result.classList.contains('is-long'), true);
    stubDom.keydown('.');
    for (const key of '345') stubDom.keydown(key);
    assert.equal(stubDom.result.classList.contains('is-longer'), true);
    stubDom.keydown('Escape');
    assert.equal(stubDom.result.classList.contains('is-long'), false);
    assert.equal(stubDom.result.classList.contains('is-longer'), false);
  });
});

describe('index.html accessibility markup', async () => {
  const { readFile } = await import('node:fs/promises');
  const html = await readFile(new URL('./index.html', import.meta.url), 'utf8');

  it('has an aria-live="polite" result display', () => {
    assert.match(html, /id="result"[^>]*aria-live="polite"/);
  });

  it('labels symbol buttons', () => {
    for (const label of ['Divide', 'Multiply', 'Subtract', 'Backspace']) {
      assert.match(html, new RegExp(`aria-label="${label}"`));
    }
  });

  it('uses semantic buttons only for keys', () => {
    assert.doesNotMatch(html, /<div[^>]*class="key/);
  });
});

describe('ui: end-to-end user scenarios', () => {
  const type = (keys) => { for (const key of keys) stubDom.keydown(key); };

  it('0.1 + 0.2 = shows 0.3', () => {
    type(['0', '.', '1', '+', '0', '.', '2', 'Enter']);
    assert.equal(stubDom.result.textContent, '0.3');
    assert.equal(stubDom.history.textContent, '0.1 + 0.2 =');
  });

  it('5 + 2 = = = shows 11', () => {
    type(['5', '+', '2', '=', '=', '=']);
    assert.equal(stubDom.result.textContent, '11');
  });

  it('5 / 0 = shows the error and C recovers', () => {
    type(['5', '/', '0', '=']);
    assert.equal(stubDom.result.textContent, 'Cannot divide by zero');
    assert.equal(stubDom.result.classList.contains('is-error'), true);
    type(['Escape']);
    assert.equal(stubDom.result.textContent, '0');
    assert.equal(stubDom.result.classList.contains('is-error'), false);
  });

  it('works the same through mouse clicks', () => {
    stubDom.click('digit', '5');
    stubDom.click('operator', '+');
    stubDom.click('digit', '3');
    stubDom.click('operator', '*');
    assert.equal(stubDom.result.textContent, '8');
    assert.equal(stubDom.history.textContent, '8 ×');
    stubDom.click('digit', '2');
    stubDom.click('equals');
    assert.equal(stubDom.result.textContent, '16');
  });

  it('shows active feedback for every mapped key and clears it on keyup', () => {
    for (const key of Object.keys(CLICK_FOR)) {
      const button = stubDom.buttonForKey(key === '=' ? 'Enter' : key);
      stubDom.keydown(key);
      assert.equal(button.classList.contains('is-active'), true, key);
      stubDom.keyup(key);
      assert.equal(button.classList.contains('is-active'), false, key);
    }
  });
});

describe('ui: responsive layout and styling', async () => {
  const { readFile } = await import('node:fs/promises');
  const html = await readFile(new URL('./index.html', import.meta.url), 'utf8');
  const css = await readFile(new URL('./styles.css', import.meta.url), 'utf8');

  it('declares a mobile viewport', () => {
    assert.match(html, /<meta name="viewport" content="width=device-width, initial-scale=1">/);
  });

  it('declares a page language and loads the module script', () => {
    assert.match(html, /<html lang="en">/);
    assert.match(html, /<script type="module" src="app\.js">/);
  });

  it('every key is a typed <button> with an action', () => {
    const buttons = html.match(/<button\b[^>]*>/g) ?? [];
    assert.equal(buttons.length, 20);
    for (const tag of buttons) {
      assert.match(tag, /type="button"/);
      assert.match(tag, /data-action="/);
    }
  });

  it('has all required keys', () => {
    const labels = [...html.matchAll(/<button\b[^>]*>([^<]*)<\/button>/g)].map((match) => match[1]);
    for (const label of [...'0123456789', '.', '+', '−', '×', '÷', '=', '+/-', '⌫', 'CE', 'C']) {
      assert.ok(labels.includes(label), `missing key ${label}`);
    }
  });

  it('keeps a 4-column grid and a width capped container that shrinks on small screens', () => {
    assert.match(css, /grid-template-columns:\s*repeat\(4,\s*1fr\)/);
    assert.match(css, /width:\s*min\(100%,\s*380px\)/);
    assert.match(css, /@media \(max-width:\s*360px\)/);
  });

  it('truncates long values instead of overflowing the display', () => {
    assert.match(css, /overflow:\s*hidden/);
    assert.match(css, /text-overflow:\s*ellipsis/);
    assert.match(css, /white-space:\s*nowrap/);
    assert.match(css, /\.display__result\.is-long\b/);
    assert.match(css, /\.display__result\.is-longer\b/);
  });

  it('provides visible focus and active styles and respects reduced motion', () => {
    assert.match(css, /\.key:focus-visible\s*\{[^}]*outline:/);
    assert.match(css, /\.key\.is-active/);
    assert.match(css, /prefers-reduced-motion:\s*reduce/);
  });

  it('styles the error state', () => {
    assert.match(css, /\.display__result\.is-error/);
  });
});
