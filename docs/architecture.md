# Architecture

Better Code Review is a Chrome extension. A helper program and an agent are optional.

In the diagrams, green is the extension, blue is the helper and what it provides, purple is the agent, and grey is outside this project. Dashed boxes and arrows are optional.

![The extension works with GitHub on its own. An optional helper talks to GitHub and to an optional agent, and has an MCP server for your agent.](images/architecture.svg)


## The parts

- **Extension.** Adds the review tools to GitHub pages. It works on its own.
- **[Helper](guides/helper.md).** A program on your computer that does what a web page can't. It uses your `gh` sign-in, is started by Chrome or by your agent with the `mcp` command, and opens no network port.
- **Agent adapter.** A program the helper runs to do what the agent buttons ask, on your own account. It has all your rights. One for Claude comes with the helper and uses auto permission mode. To use another agent, see [Adapters](../helper/adapters/README.md).
- **MCP server.** Part of the helper, giving the agent you work in [tools for your comments](guides/work-with-your-agent.md). Your agent may also reach GitHub in other ways, such as `gh`, which its own permission settings control.
- **Copy prompt.** Copies a comment as text to paste into any agent, without the helper.

## Statuses, annotations and drafts

![The extension and your agent share the helper's copy of your statuses, annotations and drafts](images/sync.svg)

The extension saves these in Chrome. The helper keeps a second copy, because your agent can't read Chrome's storage. The two sync while a pull request page is open. The later change to each field is kept, except that a draft written without seeing the other is joined to it.

## Data and versions

- Where data is kept: [the helper's folders](guides/helper.md#folders) and [Privacy](guides/privacy.md#what-stays-on-your-computer). See also the [review file format](reviewer-contract.md).
- What leaves your computer: [Privacy](guides/privacy.md#what-goes-to-github).
- The extension and the helper update separately. See the [message contract](../extension/CONTRACT.md#versions).
