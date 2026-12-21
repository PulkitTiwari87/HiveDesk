'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { THEMES, THEME_IDS, themeForDate, lobbyTheme, easter, thanksgiving } = require('../src/renderer/seasons');

const on = (y, m, d) => themeForDate(new Date(y, m - 1, d));

test('holidays and seasons follow the calendar', () => {
  assert.equal(on(2026, 12, 22), 'christmas');
  assert.equal(on(2026, 12, 4), 'hanukkah');
  assert.equal(on(2027, 1, 1), 'newyear');
  assert.equal(on(2026, 12, 31), 'newyear');
  assert.equal(on(2027, 2, 14), 'valentine');
  assert.equal(on(2027, 2, 20), 'winter');
  assert.equal(on(2027, 3, 17), 'stpatrick');
  assert.equal(on(2027, 4, 20), 'spring');
  assert.equal(on(2026, 6, 10), 'pride');
  assert.equal(on(2026, 6, 29), 'independence');
  assert.equal(on(2026, 7, 4), 'independence');
  assert.equal(on(2026, 7, 20), 'summer');
  assert.equal(on(2026, 9, 30), 'autumn');
  assert.equal(on(2026, 10, 31), 'halloween');
  assert.equal(on(2026, 11, 8), 'diwali');
  assert.equal(on(2026, 11, 26), 'thanksgiving');
  assert.equal(on(2026, 2, 17), 'lunarnewyear');
  assert.equal(on(2026, 3, 20), 'eid');
  assert.equal(on(2031, 11, 8), 'autumn', 'moon-calendar holidays outside the table fall back to the season');
});

test('easter and thanksgiving are computed', () => {
  const ymd = (t) => { const d = new Date(t); return [d.getFullYear(), d.getMonth() + 1, d.getDate()]; };
  assert.deepEqual(ymd(easter(2026)), [2026, 4, 5]);
  assert.deepEqual(ymd(easter(2027)), [2027, 3, 28]);
  assert.deepEqual(ymd(thanksgiving(2026)), [2026, 11, 26]);
  assert.equal(on(2026, 4, 1), 'easter');
});

test('lobby setting: auto follows the date, ids pass, junk falls back to classic', () => {
  const xmas = new Date(2026, 11, 22);
  assert.equal(lobbyTheme('auto', xmas), 'christmas');
  assert.equal(lobbyTheme(undefined, xmas), 'christmas');
  assert.equal(lobbyTheme('halloween', xmas), 'halloween');
  assert.equal(lobbyTheme('nonsense', xmas), 'classic');
});

test('every theme has a unique id and office.js draws it', () => {
  assert.equal(new Set(THEME_IDS).size, THEME_IDS.length);
  assert.ok(THEMES.every((t) => t.label && ['Looks', 'Seasons', 'Holidays'].includes(t.group)));
  const office = fs.readFileSync(path.join(__dirname, '../src/renderer/office.js'), 'utf8');
  for (const id of THEME_IDS) assert.match(office, new RegExp(`\\b${id}:`), `office.js has no palette for "${id}"`);
});
