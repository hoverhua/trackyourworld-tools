import { withTerminal } from './terminal.mjs';
import { TrackYourWorldError } from './session.mjs';

export function runWorkVerification(client, terminal = withTerminal) {
  return terminal(async ask => {
    const email = (await ask('输入本人工作邮箱并回车，星迹将向该地址发送验证码：')).trim();
    if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new TrackYourWorldError('INVALID_INPUT', '请输入有效的工作邮箱。');
    }
    await client.sendWorkCode(email);
    const code = (await ask('工作邮箱收到的 6 位验证码（输入时隐藏）：', { hidden: true })).trim();
    if (!/^\d{6}$/.test(code)) throw new TrackYourWorldError('INVALID_INPUT', '请输入 6 位数字验证码。');
    await client.verifyWorkCode(email, code);
    return { verified: true };
  });
}
