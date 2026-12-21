'use strict';
// Theme catalogue and calendar: which look the office wears today. No drawing here (office.js draws), so
// it loads in the renderer and in node tests. Northern-hemisphere seasons.
(function (root) {
  const THEMES = [
    // [id, label, group]
    ['classic', 'Classic office', 'Looks'], ['loft', 'Loft', 'Looks'], ['lab', 'Lab', 'Looks'], ['studio', 'Studio', 'Looks'],
    ['garden', 'Garden', 'Looks'], ['night', 'Night shift', 'Looks'], ['sunset', 'Sunset', 'Looks'],
    ['winter', 'Winter', 'Seasons'], ['spring', 'Spring', 'Seasons'], ['summer', 'Summer', 'Seasons'], ['autumn', 'Autumn', 'Seasons'],
    ['christmas', 'Christmas', 'Holidays'], ['newyear', "New Year's", 'Holidays'], ['valentine', "Valentine's Day", 'Holidays'],
    ['stpatrick', "St. Patrick's Day", 'Holidays'], ['easter', 'Easter', 'Holidays'], ['pride', 'Pride', 'Holidays'],
    ['independence', 'Independence Day (US)', 'Holidays'], ['halloween', 'Halloween', 'Holidays'], ['thanksgiving', 'Thanksgiving (US)', 'Holidays'],
    ['diwali', 'Diwali', 'Holidays'], ['lunarnewyear', 'Lunar New Year', 'Holidays'], ['eid', 'Eid al-Fitr', 'Holidays'], ['hanukkah', 'Hanukkah', 'Holidays'],
  ].map(([id, label, group]) => ({ id, label, group }));
  const THEME_IDS = THEMES.map((t) => t.id);

  // Moon-calendar holidays have no formula: first day per year, approximate (the moon sighting can move them by a day).
  // Outside these years they are skipped and the season shows; pick them by hand in the theme picker any time.
  const LUNAR = {
    lunarnewyear: { 2026: '02-17', 2027: '02-06', 2028: '01-26', 2029: '02-13', 2030: '02-03' },
    diwali: { 2026: '11-08', 2027: '10-29', 2028: '10-17', 2029: '11-05', 2030: '10-26' },
    eid: { 2026: '03-20', 2027: '03-09', 2028: '02-26', 2029: '02-14', 2030: '02-04' },
    hanukkah: { 2026: '12-04', 2027: '12-24', 2028: '12-12', 2029: '12-01', 2030: '12-20' },
  };

  const day = (y, m, d) => new Date(y, m - 1, d).getTime();
  const DAY = 86400000;

  function easter(y) { // anonymous Gregorian computus
    const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25);
    const g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4;
    const l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
    const month = Math.floor((h + l - 7 * m + 114) / 31), dd = ((h + l - 7 * m + 114) % 31) + 1;
    return day(y, month, dd);
  }
  function thanksgiving(y) { // fourth Thursday of November
    const first = new Date(y, 10, 1).getDay();
    return day(y, 11, 1 + ((4 - first + 7) % 7) + 21);
  }
  const lunarStart = (id, y) => (LUNAR[id][y] ? day(y, +LUNAR[id][y].slice(0, 2), +LUNAR[id][y].slice(3)) : null);

  /** Holiday windows for a year as [id, firstDay, lastDay], inclusive. Moon-calendar ones come first so they win overlaps. */
  function holidays(y) {
    const out = [];
    const span = { lunarnewyear: [-1, 6], diwali: [-2, 3], eid: [0, 2], hanukkah: [0, 7] };
    for (const id of Object.keys(span)) {
      const s = lunarStart(id, y);
      if (s !== null) out.push([id, s + span[id][0] * DAY, s + span[id][1] * DAY]);
    }
    out.push(
      ['newyear', day(y, 12, 29), day(y + 1, 1, 3)], ['newyear', day(y - 1, 12, 29), day(y, 1, 3)],
      ['christmas', day(y, 12, 10), day(y, 12, 28)],
      ['valentine', day(y, 2, 7), day(y, 2, 14)],
      ['stpatrick', day(y, 3, 10), day(y, 3, 17)],
      ['easter', easter(y) - 7 * DAY, easter(y) + DAY],
      ['independence', day(y, 6, 28), day(y, 7, 5)], // before Pride so the last days of June are fireworks
      ['pride', day(y, 6, 1), day(y, 6, 30)],
      ['halloween', day(y, 10, 20), day(y, 11, 1)],
      ['thanksgiving', thanksgiving(y) - 3 * DAY, thanksgiving(y) + DAY],
    );
    return out;
  }

  function season(d) {
    const md = (d.getMonth() + 1) * 100 + d.getDate();
    if (md >= 1221 || md < 320) return 'winter';
    if (md < 621) return 'spring';
    if (md < 923) return 'summer';
    return 'autumn';
  }

  /** The theme for a date: an active holiday, else the season. */
  function themeForDate(d = new Date()) {
    const t = day(d.getFullYear(), d.getMonth() + 1, d.getDate());
    const hit = holidays(d.getFullYear()).find(([, a, b]) => t >= a && t <= b);
    return hit ? hit[0] : season(d);
  }

  /** What the Lobby wears for a setting: "auto" follows the calendar, otherwise a theme id (unknown ids fall back to classic). */
  function lobbyTheme(setting, d) {
    if (!setting || setting === 'auto') return themeForDate(d);
    return THEME_IDS.includes(setting) ? setting : 'classic';
  }

  const api = { THEMES, THEME_IDS, themeForDate, lobbyTheme, easter, thanksgiving };
  root.Seasons = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
