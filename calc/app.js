// DOM binding only. State logic lives in controller.js.
import { createController, keyToAction, normalizeKey } from './controller.js';

/**
 * Wire a calculator controller to a document (real or stubbed).
 * @param {Document} documentRoot
 * @returns {ReturnType<typeof createController>}
 */
export function mountCalculator(documentRoot) {
  const controller = createController();
  const historyElement = documentRoot.getElementById('history');
  const resultElement = documentRoot.getElementById('result');
  const keypadElement = documentRoot.querySelector('.keys');

  const buttonsByKey = new Map();
  for (const button of documentRoot.querySelectorAll('.key[data-key]')) {
    buttonsByKey.set(button.dataset.key, button);
  }

  function render() {
    const view = controller.getView();
    resultElement.textContent = view.main;
    historyElement.textContent = view.history;
    resultElement.classList.toggle('is-error', view.isError);
    resultElement.classList.toggle('is-long', view.isLong);
    resultElement.classList.toggle('is-longer', view.isLonger);
  }

  keypadElement.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-action]');
    if (!button) return;
    controller.press(button.dataset.action, button.dataset.value);
    render();
  });

  documentRoot.addEventListener('keydown', (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const mappedAction = keyToAction(event.key);
    if (!mappedAction) return;
    // Prevent focused-button re-click on Enter and browser quick-find on "/".
    event.preventDefault();
    buttonsByKey.get(normalizeKey(event.key))?.classList.add('is-active');
    if (!event.repeat || event.key === 'Backspace') {
      controller.press(mappedAction.action, mappedAction.value);
      render();
    }
  });

  documentRoot.addEventListener('keyup', (event) => {
    buttonsByKey.get(normalizeKey(event.key))?.classList.remove('is-active');
  });

  render();
  return controller;
}

if (typeof document !== 'undefined') {
  mountCalculator(document);
}
