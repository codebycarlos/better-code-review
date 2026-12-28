import { screen, el } from './page.ts';

export default { title: 'To approve' };

// In reading order: the story, its name and the one thing to decide.
const ROWS = [
  ["5a-1-comment-blocks--your-pending-ai-comment", "Your pending AI comment", "Is the header, convention box and button row right?"],
  ["5a-1-comment-blocks--nitpick", "Nitpick", "Is plain text on the first line enough to mark a nitpick?"],
  ["5a-1-comment-blocks--convention-closed", "Convention closed", "Is the closed row clear about what it holds?"],
  ["5a-1-comment-blocks--your-typed-comment", "Your typed comment", "Should a comment you typed look the same, without the AI label?"],
  ["5a-1-comment-blocks--copy-prompt-on-your-comment", "Copy prompt on your comment", "Are the two choices and their wording right?"],
  ["5a-1-comment-blocks--copied", "Copied", "Is the button label changing enough of a confirmation?"],
  ["5a-1-comment-blocks--copy-failed", "Copy failed", "Is this the right place for the failure message?"],
  ["5a-1-comment-blocks--set-status-menu", "Set status menu", "Are Needs work and Ready the right choices?"],
  ["5a-1-comment-blocks--status-improve", "Status: Needs work", "Is a yellow dot a clear mark for Needs work?"],
  ["5a-1-comment-blocks--status-ready", "Status: Ready", "Is a green dot a clear mark for Ready?"],
  ["5a-1-comment-blocks--set-status-menu-with-clear", "Clear status", "Is Clear status in the right place?"],
  ["5a-1-comment-blocks--three-dots", "Three dots", "Are the private items clearly separate from GitHub's?"],
  ["5a-1-comment-blocks--comment-on-no-file", "Comment with no file", "Is it right to hide Open in editor here?"],
  ["5a-1-comment-blocks--waiting-on-your-pull-request", "Waiting on your pull request", "Are Draft reply with AI and Copy prompt enough under the comment?"],
  ["5a-1-comment-blocks--waiting-on-your-pull-request-copy-prompt", "Copy prompt on your pull request", "Is Prompt to address this comment the right first choice?"],
  ["5a-1-comment-blocks--waiting-on-colleagues-pull-request", "Waiting on a colleague's pull request", "Are Draft reply with AI and Copy prompt the right buttons?"],
  ["5a-1-comment-blocks--three-dots-on-someone-elses", "Three dots on someone else's", "Are these the right items?"],
  ["5a-1-comment-blocks--your-posted-comment", "Your posted comment", "Is a status worth setting on a comment you have posted?"],
  ["5a-1-status--open-menu", "Status of a submitted comment", "Are Open, Addressed and Resolved clear?"],
  ["5a-1-status--new-reply", "New reply", "Is it clear that someone answered after you marked it Addressed?"],
  ["5a-1-comment-blocks--nothing-added", "Nothing added", "Is it right that these get no buttons?"],
  ["5a-2-top-of-the-pull-request--your-pull-request-three-waiting", "Beside the top buttons", "Are the count and button order right?"],
  ["5a-2-top-of-the-pull-request--copy-prompt-for-all-comments", "Copy prompt for all", "Is the bulk wording right?"],
  ["5a-2-top-of-the-pull-request--copy-prompt-for-one-comment", "Copy prompt for one", "Is the singular wording right?"],
  ["5a-2-top-of-the-pull-request--nothing-waiting", "Nothing waiting", "Should the button disappear, as here?"],
  ["5a-2-top-of-the-pull-request--merged", "Merged", "Is removing the button right?"],
  ["5a-2-top-of-the-pull-request--actions-with-ai-comments", "Copy prompt menu with AI", "Are the groups and their hints right?"],
  ["5a-3-private-note--empty", "Private note", "Is the box close enough to GitHub's?"],
  ["5a-3-private-note--filled", "Private note filled", "Is the line about Copy prompt clear?"],
  ["5a-3-private-note--save-failed", "Private note not saved", "Is the message right?"],
  ["5a-4-tracker--pending-comments", "Tracker, your pending comments", "Is it clear how many are ready and which need work?"],
  ["5a-4-tracker--files-viewed", "Tracker, files", "Is it clear what is left to view?"],
  ["5a-4-tracker--comments-to-address", "Tracker, your own pull request", "Are the words right for comments to address?"],
  ["new-features-next-and-previous-comment--new-pending-scrolled", "Tracker in GitHub's bar", "Does the row read well in order?"],
  ["5a-5-submit-review--not-all-ready", "Submit check", "Is one warning line the right weight?"],
  ["5a-5-submit-review--all-ready", "Submit with every comment ready", "Is it right to add only Insert AI summary?"],
  ["5a-5-submit-review--your-own-pull-request", "Submit on your own pull request", "Is the sentence about Comment right?"],
  ["5a-7-empty-and-error-states--git-hub-unreachable", "GitHub unreachable", "Is the message and button right?"],
  ["5a-7-empty-and-error-states--comment-gone", "Comment gone", "Is offering Copy right?"],
  ["5a-7-empty-and-error-states--review-submitted", "Review submitted meanwhile", "Is offering Copy right?"],
  ["5a-7-empty-and-error-states--newer-saved-review", "Newer saved review", "Is the next step clear?"],
  ["5a-7-empty-and-error-states--no-comments-at-all", "No comments", "Is showing no buttons of ours right?"],
  ["5a-8-the-extension-on-a-saved-page--files-changed", "Today's extension on a saved page", "Nothing to approve: it shows the real extension runs in Storybook."]
];

export const ToApprove = { name: 'To approve', render: () => screen('to-approve', el('div', { class: 'gh-approve' }, el('h1', {}, 'Release 5a: to approve'),
  el('p', {}, 'Switch Theme and Viewport in the toolbar to see each in dark and at 400 wide.'),
  el('ol', {}, ...ROWS.map(([id, name, question]) => el('li', {}, el('a', { href: './?path=/story/' + id, target: '_top' }, name), '. ' + question))))) };
