/**
 * The HTML of the site's e-mails (sent with Plunk by app/api/contact). Pure: the admin preview renders
 * the same markup in the browser.
 */

const LOGO_URL = "https://media.bitumad.mg/bitumad_logo_cercle_remove_v2_zcpvnc.webp";

/** Text as HTML, line breaks kept. Plunk also reads Liquid in the body, so every "{" is neutralised. */
export function escapeText(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replaceAll("{", "&#123;")
    .replace(/\r?\n/g, "<br/>");
}

/** A field value of a notification, "—" when empty. */
export function escapeHtml(value: unknown): string {
  return escapeText(value === null || value === undefined || value === "" ? "—" : String(value));
}

export function renderRow(label: string, value: unknown) {
  return `
    <tr>
      <td style="padding:12px 0;border-bottom:1px solid #e5e2d8;vertical-align:top;width:180px;">
        <span style="font-family:Arial,Helvetica,sans-serif;font-size:13px;font-weight:700;color:#1D9E75;text-transform:uppercase;letter-spacing:.04em;">${label}</span>
      </td>
      <td style="padding:12px 0;border-bottom:1px solid #e5e2d8;vertical-align:top;">
        <span style="font-family:Arial,Helvetica,sans-serif;font-size:15px;color:#161614;">${escapeHtml(value)}</span>
      </td>
    </tr>`;
}

export function renderEmailTemplate(heading: string, tag: string, rows: string) {
  return `
  <div style="background-color:#f5f2eb;padding:32px 16px;font-family:Arial,Helvetica,sans-serif;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;margin:0 auto;background-color:#ffffff;border-radius:12px;overflow:hidden;border:1px solid #e5e2d8;">
      <tr>
        <td style="background-color:#1D9E75;padding:24px 28px;text-align:left;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
            <tr>
              <td style="vertical-align:middle;">
                <img src="${LOGO_URL}" alt="Bitumad" width="40" height="40" style="display:block;border-radius:50%;background:#ffffff;" />
              </td>
              <td style="vertical-align:middle;padding-left:12px;">
                <span style="font-family:Arial,Helvetica,sans-serif;font-size:18px;font-weight:700;color:#ffffff;">Bitumad</span><br/>
                <span style="font-family:Arial,Helvetica,sans-serif;font-size:12px;font-weight:700;color:#ffffff;letter-spacing:.06em;text-transform:uppercase;">${tag}</span>
              </td>
            </tr>
          </table>
        </td>
      </tr>
      <tr>
        <td style="padding:28px;">
          <h2 style="margin:0 0 20px;font-family:Arial,Helvetica,sans-serif;font-size:20px;color:#161614;">${heading}</h2>
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
            ${rows}
          </table>
        </td>
      </tr>
      <tr>
        <td style="padding:20px 28px;background-color:#f5f2eb;">
          <span style="font-family:Arial,Helvetica,sans-serif;font-size:12px;color:#7a776c;">Notification automatique — bitumad.mg</span>
        </td>
      </tr>
    </table>
  </div>`;
}

/** An e-mail to a visitor: a heading, then paragraphs (already escaped HTML). */
export function renderMessageTemplate(heading: string, tag: string, paragraphs: string[]) {
  return renderEmailTemplate(
    heading,
    tag,
    `<tr><td>${paragraphs
      .map((p) => `<p style="margin:0 0 14px;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.55;color:#161614;">${p}</p>`)
      .join("")}</td></tr>`,
  );
}
