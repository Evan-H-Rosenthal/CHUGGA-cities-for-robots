import {readFileSync, writeFileSync} from 'node:fs';
import {parseCity, serializeCity} from './codec.js';

export function readCity(path) {
  return parseCity(readFileSync(path, 'utf8'));
}

export function writeCity(path, value) {
  const text = serializeCity(value);
  writeFileSync(path, text, {encoding: 'utf8', flag: 'wx'});
}
