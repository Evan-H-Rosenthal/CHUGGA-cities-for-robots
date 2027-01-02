import {validateCity} from './validate.js';

export function parseCity(text) {
  return validateCity(JSON.parse(text));
}

// Write keys explicitly because JSON.stringify reorders integer-like keys.
function canonical(value, depth = 0) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  const indent = '  '.repeat(depth);
  const childIndent = indent + '  ';
  const isArray = Array.isArray(value);
  const items = isArray
    ? value.map(item => canonical(item, depth + 1))
    : Object.keys(value).sort().map(key => JSON.stringify(key) + ': ' + canonical(value[key], depth + 1));
  const [open, close] = isArray ? ['[', ']'] : ['{', '}'];
  if (!items.length) return open + close;
  return open + '\n' + childIndent + items.join(',\n' + childIndent) + '\n' + indent + close;
}

export function serializeCity(value) {
  return canonical(validateCity(value)) + '\n';
}
