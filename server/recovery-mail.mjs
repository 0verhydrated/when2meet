import nodemailer from 'nodemailer';

export const recoveryMailConfigured = () => Boolean(process.env.SMTP_URL && process.env.MAIL_FROM);
export async function sendRecoveryEmail({ to, url }) {
  if (!recoveryMailConfigured()) throw new Error('recovery-mail-unconfigured');
  const target = new URL(process.env.SMTP_URL);
  if (!['smtp:', 'smtps:'].includes(target.protocol)) throw new Error('invalid-smtp-configuration');
  const transporter = nodemailer.createTransport({ host: target.hostname, port: Number(target.port || (target.protocol === 'smtps:' ? 465 : 587)), secure: target.protocol === 'smtps:', auth: target.username ? { user: decodeURIComponent(target.username), pass: decodeURIComponent(target.password) } : undefined, requireTLS: true, connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 15000 });
  try {
    await transporter.sendMail({ from: process.env.MAIL_FROM, to, subject: 'When2Meet 비밀번호 재설정', text: `비밀번호를 바꾸려면 아래 링크를 열어 주세요. 링크는 30분 동안 한 번만 사용할 수 있습니다.\n\n${url}\n\n본인이 요청하지 않았다면 이 메일을 무시해 주세요.` });
  } finally { transporter.close(); }
}
