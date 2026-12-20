import { createServer } from 'node:http';
import { setTimeout } from 'node:timers/promises';

let release;
let generations = 0;

createServer(async (request, response) => {
  response.setHeader('Content-Type', 'application/json');
  if (request.url === '/v1/pending')
    return response.writeHead(release ? 200 : 404).end('{}');
  if (request.url === '/v1/release') {
    release?.();
    return response.end('{}');
  }
  if (request.url !== '/v1/responses' || request.method !== 'POST') {
    response.writeHead(404).end('{}');
    return;
  }

  try {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const { input, model, store, stream } = JSON.parse(Buffer.concat(chunks));
    const notes = JSON.parse(input);
    if (
      store !== false ||
      stream === true ||
      !notes.length ||
      model !== 'system-test-model' ||
      notes.some(
        (note) => !/^\d{4}-\d{2}-\d{2}$/.test(note.date) || 'timestamp' in note,
      )
    ) {
      response.writeHead(400).end('{}');
      return;
    }
    if (notes.some(({ content }) => content === 'Simulate provider failure')) {
      response.writeHead(503).end('{}');
      return;
    }

    if (notes.some((n) => n.content === 'Hold generation for deletion')) {
      await Promise.race([
        new Promise((resolve) => {
          release = resolve;
        }),
        setTimeout(10000),
      ]);
      release = undefined;
    }
    generations += 1;
    const header = {
      id: `resp_${generations}`,
      object: 'response',
    };
    const item = {
      id: 'msg_1',
      type: 'message',
      role: 'assistant',
      content: [],
    };
    const part = { type: 'output_text', text: '', annotations: [] };
    const opening = '### Follow-up\n\n';
    const narrative = [
      opening,
      `Generation ${generations}. ${notes.map(({ content }) => content).join(' ')}\n\n`,
      `- Recorded on ${notes[0].date}.\n\n`,
      '<button>Untrusted HTML</button>\n\n',
      '[Outside link](https://example.invalid) ![Outside image](https://example.invalid/image)',
    ].join('');
    if (
      notes.some(
        ({ content }) =>
          content === 'Discussed the results at the follow-up visit.',
      )
    ) {
      await setTimeout(1200);
    }
    response.end(
      JSON.stringify({
        ...header,
        status: notes.some(
          ({ content }) => content === 'Incomplete provider response',
        )
          ? 'incomplete'
          : 'completed',
        output: [{ ...item, content: [{ ...part, text: narrative }] }],
      }),
    );
  } catch {
    if (!response.headersSent) response.writeHead(400);
    response.end();
  }
}).listen(0, '127.0.0.1', function () {
  process.stdout.write(`http://127.0.0.1:${this.address().port}/v1\n`);
});
