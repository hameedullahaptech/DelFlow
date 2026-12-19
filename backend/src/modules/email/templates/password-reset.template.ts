import type { PasswordResetMessage } from '../mail-adapter.interface';

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function passwordResetTemplate(message: PasswordResetMessage): string {
  const name = escapeHtml(message.userName);
  const url = escapeHtml(message.resetUrl);
  const expires = escapeHtml(message.expiresAt);
  return `<!doctype html>
<html lang="en">
  <body style="margin:0;background:#f4f6f8;font-family:Arial,sans-serif;color:#172033">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
      <tr><td align="center" style="padding:32px 16px">
        <table role="presentation" width="100%" style="max-width:600px;background:#ffffff;border-radius:12px;padding:32px">
          <tr><td>
            <h1 style="font-size:22px;margin:0 0 16px">Reset your DelFlow password</h1>
            <p style="font-size:15px;line-height:1.6">Hello ${name},</p>
            <p style="font-size:15px;line-height:1.6">We received a request to reset your password. This link expires at ${expires}.</p>
            <p style="margin:28px 0">
              <a href="${url}" style="background:#1e3a8a;color:#ffffff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:600">Reset password</a>
            </p>
            <p style="font-size:13px;color:#64748b">If you did not request this, you can safely ignore this email.</p>
            <p style="font-size:12px;color:#94a3b8">DelFlow · Enterprise project management</p>
          </td></tr>
        </table>
      </td></tr>
    </table>
  </body>
</html>`;
}
