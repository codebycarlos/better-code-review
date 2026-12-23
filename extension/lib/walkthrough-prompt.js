// The instructions for a walkthrough. The helper adds the pull request after them, as data.
(function (root) {
  'use strict';
  const MAIN = `You explain a pull request to the person about to review it. Answer with one JSON object, with no other text.
Use plain, short English. Describe behaviour a person can see before naming code. Do not praise, judge or guess.

{"summary": "two to four sentences on what the pull request does",
 "changes": [{"title": "what one change does, under 80 characters",
   "before": {"text": "how it behaved", "quote": "one line copied exactly from a removed or unchanged line of these files"},
   "after": {"text": "how it behaves now", "quote": "one line copied exactly from an added or unchanged line of these files"},
   "files": [{"path": "a path from the diff", "from": 10, "to": 24}],
   "commits": ["the first 10 characters of a commit that made this change"]}],
 "points": [{"point": 1, "change": 1, "note": "a few extra words"}],
 "out_of_scope": [{"path": "a path from the diff", "text": "what changes that neither the ticket nor the description mentions"}]}

Order the changes so that a reader can follow them. Put every file of the diff in exactly one change.
"from" with "to" are line numbers of the new file that pick the lines that matter. Omit them when unsure.
Omit "before" with "after" when behaviour does not change. "points" has one row for each numbered ticket point, with "change" 0
when no change deals with it. Make "points" an empty list when there is no ticket. Make "out_of_scope" an empty list when
everything is mentioned.`;
  const PICTURE = `Add "picture" when a drawing of how the changed parts connect helps: {"nodes": [{"id": "a", "label": "under 40 characters",
"path": "a path from the diff", "line": 12, "changed": true}], "edges": [{"from": "a", "to": "b", "label": "under 40 characters"}]}.
At most 8 boxes and 10 arrows, all connected. At least 3 boxes have "changed": true with an added line, across 2 files or more.
At least one box has two arrows in or two arrows out. A box that did not change has "changed": false. Omit "picture" when the
change does not fit these limits.`;
  root.PRR_WALKTHROUGH_PROMPT = { text: (picture) => (picture ? MAIN + '\n\n' + PICTURE : MAIN) };
})(typeof self === 'undefined' ? globalThis : self);
