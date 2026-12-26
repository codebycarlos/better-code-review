// The one reader of the JSON in an AI's answer: PRR_JSON.read(text) gives the object or list, or null.
declare var PRR_JSON: { read(raw: unknown): object | null };
(function (root: typeof globalThis) {
  'use strict';
  if (root.PRR_JSON) return;

  function parse(text: string): object | null {
    try {
      const value = JSON.parse(text);
      return value && typeof value === 'object' ? value : null;
    } catch (e) { return null; }
  }

  // The whole text, else from the first { to the last }, else one fenced block. Never a later or inner opening.
  function read(raw: unknown) {
    const text = String(raw == null ? '' : raw).trim();
    const whole = parse(text);
    if (whole) return whole;
    const open = text.indexOf('{');
    // an object inside a list or after a key is a piece of something cut off
    if (open >= 0 && !/^\[|(?:\[|"\s*:)$/.test(text.slice(0, open).replace(/```(?:json)?\s*$/i, '').trim())) {
      const found = parse(text.slice(open, text.lastIndexOf('}') + 1));
      if (found) return found;
    }
    const fences = text.split(/```(?:json\b)?/i);
    return fences.length === 3 && !/[{[]/.test(fences[0]) ? parse(fences[1].trim()) : null;
  }

  root.PRR_JSON = { read };
})(typeof self === 'undefined' ? globalThis : self);
