// The MCP server an Address run is given, with one tool: `record <run id>`. One JSON-RPC message a line.
import { createInterface } from 'node:readline';
import * as address from './address.ts';
import { Failure, NAME, VERSION } from './common.ts';

const HOW = 'Report your work with the record tool as you go, or it is lost. Before you edit anything, send folder. '
  + 'After each commit, send commit. When you have finished with a comment, send its key and outcome, with a note '
  + 'saying why for not_addressed, and a reply for a comment that needs one.';
const text = (description: string) => ({ type: 'string', description });
const TOOL = {
  name: 'record',
  description: HOW,
  inputSchema: {
    type: 'object',
    properties: {
      key: text('The key of the comment this is about.'),
      outcome: { type: 'string', enum: ['addressed', 'not_addressed'] },
      note: text('What you did, or why you changed nothing.'),
      reply: text('A draft reply to the comment.'),
      folder: text('The full path of the folder you are working in.'),
      commit: text('The hash of a commit you made.'),
    },
    additionalProperties: false,
  },
};

export async function serve(id: string): Promise<void> {
  process.umask(0o077);
  for await (const line of createInterface({ input: process.stdin })) {
    let message: any;
    try { message = JSON.parse(line); } catch { continue; }
    if (!message || !('id' in message)) continue;
    const { method, params } = message;
    let result: object | undefined;
    if (method === 'initialize') {
      result = { protocolVersion: params?.protocolVersion ?? '2025-06-18', capabilities: { tools: {} },
        serverInfo: { name: NAME, version: VERSION }, instructions: HOW };
    } else if (method === 'ping') result = {};
    else if (method === 'tools/list') result = { tools: [TOOL] };
    else if (method === 'tools/call' && params?.name === TOOL.name) {
      try {
        await address.record(id, params.arguments ?? {});
        result = { content: [{ type: 'text', text: 'Recorded.' }], isError: false };
      } catch (err) {
        result = { content: [{ type: 'text', text: err instanceof Failure ? err.message : 'It could not be recorded.' }], isError: true };
      }
    }
    const reply = { jsonrpc: '2.0', id: message.id, ...(result ? { result } : { error: { code: -32601, message: 'Method not found' } }) };
    process.stdout.write(JSON.stringify(reply) + '\n');
  }
}
