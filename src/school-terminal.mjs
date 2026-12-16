import { stderr } from 'node:process';
import { withTerminal } from './terminal.mjs';
import { TrackYourWorldError } from './session.mjs';

function showPending(review, print) {
  if (!/^[a-f0-9-]{36}$/i.test(review.requestId) || !/^[a-f0-9]{10}$/i.test(review.challenge)) {
    throw new TrackYourWorldError('INVALID_RESPONSE', '服务返回的待审资料不完整，请稍后重新查看。');
  }
  print('待审申请编号：' + review.requestId);
  if (typeof review.reviewContact === 'string' && /^[^\s@\x00-\x1f\x7f]+@[^\s@\x00-\x1f\x7f]+$/u.test(review.reviewContact)) {
    print('请用申请编号向审核员预约：' + review.reviewContact);
  }
  print('本人核对码：' + review.challenge + '。请在核验现场向审核员展示当前已登录终端。');
}

export async function runSchoolVerification(client, terminal = withTerminal, print = line => stderr.write(line + '\n')) {
  return terminal(async ask => {
    const { data: review } = await client.getSchoolVerification();
    if (!review || !['unverified', 'verified', 'revoked', 'expired', 'rejected', 'pending'].includes(review.status)) {
      throw new TrackYourWorldError('INVALID_RESPONSE', '无法读取当前账号的学生认证状态。');
    }
    const current = { status: review.status, schoolMatchingEligible: review.schoolMatchingEligible === true };
    if (review.status === 'pending' || review.status === 'verified') {
      if (review.status === 'pending') showPending(review, print);
      else print(current.schoolMatchingEligible ? '当前在读认证可以使用同校匹配。' : '当前在读徽章未登记同校权限。撤销后可重新申请并授权同校匹配。');
      const action = await ask('如需撤回当前申请或徽章，请输入「撤回」，否则按回车结束：');
      if (action.trim() !== '撤回') return current;
      await client.withdrawSchoolVerification();
      print('已撤回。需要重新申请时运行同一命令。');
      return { status: 'unverified', schoolMatchingEligible: false };
    }
    if (review.available !== true) {
      print('当前服务暂未开放学生人工核验。');
      return current;
    }
    print('请准备本人有效的学信网《教育部学籍在线验证报告》。提交后需预约人工核验姓名、在读状态和本人身份。');
    print('本机将姓名和报告在线验证码发给当前星迹 API。审核或撤回后清除，待审最多保留七天。');
    if ((await ask('同意提交这两项资料进行核验？输入「同意」继续：')).trim() !== '同意') return current;
    const schoolMatchingConsent = (await ask('是否同时允许保存审核员核对的学校匹配指纹，用于与同校用户匹配？输入「同意」开启，回车仅申请在读徽章：')).trim() === '同意';
    const holderName = (await ask('报告上的姓名（隐藏输入）：', { hidden: true })).trim();
    const reportCode = (await ask('报告在线验证码（16 位，隐藏输入）：', { hidden: true })).trim();
    if (!holderName || [...holderName].length > 80 || /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(holderName) || !/^[a-z0-9]{16}$/i.test(reportCode)) {
      throw new TrackYourWorldError('INVALID_INPUT', '姓名或报告在线验证码格式无效。');
    }
    const { data: pending } = await client.submitSchoolVerification({ holderName, reportCode, consent: true, schoolMatchingConsent });
    if (pending?.status !== 'pending') throw new TrackYourWorldError('INVALID_RESPONSE', '请重新运行本命令查看提交状态。');
    showPending(pending, print);
    return { status: 'pending', schoolMatchingEligible: false };
  });
}
