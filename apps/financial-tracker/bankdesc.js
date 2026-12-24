// bankdesc.js - tidies a bank's transaction text for display (the original text is always kept separately as bankText).
// Pure. Drops reference numbers, web ids, masks and trailing dates; never returns an empty text; at most 200 characters.
'use strict';

function cleanDescription(text) {
  const orig = String(text == null ? '' : text).replace(/\s+/g, ' ').trim();
  let s = orig
    .replace(/\bWEB ID:\s*\S+/gi, ' ').replace(/\bPPD ID:\s*\S+/gi, ' ')
    .replace(/transaction #:\s*\d+/gi, ' ').replace(/#{2,}\d+/g, ' ')
    .replace(/\b\d{8,}\b/g, ' ')
    .replace(/\b(?=[A-Za-z0-9]*[A-Za-z])(?=[A-Za-z0-9]*\d)[A-Za-z0-9]{8,}\b/g, ' ')
    .replace(/\s\d{1,2}\/\d{1,2}$/, ' ')
    .replace(/\s+/g, ' ').trim();
  if (!s) s = orig;
  return s.slice(0, 200);
}

module.exports = { cleanDescription };