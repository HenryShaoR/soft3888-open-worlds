// A small hook mock for Node interaction unit tests; this does not simulate a DOM.
export function createHooks() {
  const slots = [];
  let index = 0;
  let effects = [];
  return {
    render(component) { index = 0; return component(); },
    useState(initial) {
      const slot = index++;
      if (!(slot in slots)) slots[slot] = initial;
      return [slots[slot], (next) => { slots[slot] = typeof next === "function" ? next(slots[slot]) : next; }];
    },
    useRef(initial) {
      const slot = index++;
      return slots[slot] ??= { current: initial };
    },
    useId() { return this.useRef(`test-id-${index}`).current; },
    useCallback(callback) { return callback; },
    useEffect(callback) { effects.push(callback); },
    mount() { const cleanups = effects.map((effect) => effect()); effects = []; return () => cleanups.forEach((cleanup) => cleanup?.()); },
  };
}
let current;
export function withHooks(hooks, component) {
  const previous = current;
  current = hooks;
  try { return hooks.render(component); }
  finally { current = previous; }
}
export const useState = (...args) => current.useState(...args);
export const useRef = (...args) => current.useRef(...args);
export const useCallback = (...args) => current.useCallback(...args);
export const useEffect = (...args) => current.useEffect(...args);

export const useId = (...args) => current.useId(...args);
