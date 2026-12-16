import { stdin, stderr } from 'node:process';
import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { TrackYourWorldError } from './session.mjs';

export async function withTerminal(interact) {
  if (!stdin.isTTY || !stderr.isTTY) {
    throw new TrackYourWorldError('INVALID_INPUT', '此操作需要用户在自己的交互终端输入。');
  }
  let concealed = false;
  const output = new Writable({
    write(chunk, encoding, callback) {
      if (concealed) callback();
      else stderr.write(chunk, encoding, callback);
    },
  });
  const prompt = createInterface({ input: stdin, output, terminal: true, historySize: 0 });
  const abort = new AbortController();
  const cancel = () => abort.abort();
  prompt.once('SIGINT', cancel);
  prompt.once('close', cancel);
  async function ask(label, { hidden = false } = {}) {
    concealed = hidden;
    if (hidden) stderr.write(label);
    try {
      return await prompt.question(hidden ? '' : label, { signal: abort.signal });
    } catch {
      throw new TrackYourWorldError('INVALID_INPUT', '操作已取消。');
    } finally {
      concealed = false;
      if (hidden) stderr.write('\n');
    }
  }
  try {
    return await interact(ask);
  } finally {
    prompt.close();
  }
}
