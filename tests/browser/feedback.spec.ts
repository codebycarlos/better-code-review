// The feedback links in the side panel and Preferences, and "Report this" in the layout notice.
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const H = require('./harness.ts');

const FORMS = path.join(__dirname, '..', '..', '.github', 'ISSUE_TEMPLATE');
const details = (href: any) => new URL(href).searchParams.get('details');

for (const at of ['panel/panel.html', 'options/options.html']) {
  test(at + ' links to both forms, with the versions filled in', { skip: H.skip }, async () => {
    const ctx = await H.launch();
    try {
      const page = await ctx.newPage();
      await page.goto('chrome-extension://' + H.extensionId() + '/' + at);
      const idea = page.getByRole('link', { name: 'Give feedback' });
      const bug = page.getByRole('link', { name: 'Report a bug' });
      assert.equal(await idea.isVisible() && await bug.isVisible(), true);
      for (const link of [idea, bug]) {
        const form = new URL(await link.getAttribute('href')).searchParams.get('template');
        assert.ok(fs.existsSync(path.join(FORMS, form)), form);
      }
      assert.match(details(await bug.getAttribute('href')), /^Better Code Review \S+, Chrome \d+, (macOS|Linux|Windows|ChromeOS)$/);
    } finally { await ctx.close(); }
  });
}

test('the bug form has the field the link fills in', () => {
  assert.match(fs.readFileSync(path.join(FORMS, 'bug.yml'), 'utf8'), /id: details/);
});
