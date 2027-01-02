// Transactional email sender using Resend's REST API (zero extra dependencies; works locally & on Vercel).
// Never touches Cloudflare MX records — Resend uses DNS TXT (SPF/DKIM) records only.
// Fails safely when RESEND_API_KEY is unset so order completion is never blocked.

const RESEND_URL = 'https://api.resend.com/emails';

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Formats an INR integer cleanly (e.g. 12500 -> ₹12,500).
 * @param {number} amount
 */
function formatInr(amount) {
  const n = Number(amount);
  if (!Number.isFinite(n)) return '₹0';
  return `₹${Math.round(n).toLocaleString('en-IN')}`;
}

/**
 * Builds the HTML + plain-text receipt sent from receipt@bossgrid.in when an order is completed.
 * @param {{ orderId: number, token: string, amount: number, buyerName?: string, listingName?: string, completedAt?: Date | string }} input
 */
export function buildReceiptEmail(input) {
  const orderRef = `#${input.orderId}`;
  const token = String(input.token ?? '').trim() || '—';
  const buyerName = String(input.buyerName ?? '').trim() || 'Valued Buyer';
  const listingName = String(input.listingName ?? '').trim() || 'Clash of Clans Account';
  const amountText = formatInr(input.amount);
  const dateObj = input.completedAt ? new Date(input.completedAt) : new Date();
  const dateText = Number.isNaN(dateObj.getTime())
    ? new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
    : dateObj.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });

  const subject = `Receipt for Boss Grid Order ${orderRef} (${token})`;
  const text = [
    `Hi ${buyerName},`,
    '',
    `Your Boss Grid order ${orderRef} is complete. Here is your payment receipt:`,
    '',
    `Order ID: ${orderRef}`,
    `Listing Token: ${token}`,
    `Item: ${listingName}`,
    `Amount Paid: ${amountText}`,
    `Date: ${dateText}`,
    `Status: Completed`,
    '',
    'Keep this receipt for your records. For any help, simply reply to this email or write to support@bossgrid.in.',
    '',
    '— Boss Grid by Cybernetic Crusaders Labs',
  ].join('\n');

  const html = `<!doctype html>
<html>
  <body style="margin:0;padding:24px;background:#0b0e12;color:#f3f4f6;font-family:Arial,Helvetica,sans-serif;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;margin:0 auto;background:#121720;border:1px solid #f7c13a;border-radius:14px;overflow:hidden;">
      <tr>
        <td style="padding:22px 24px;border-bottom:1px solid #242b38;">
          <div style="font-size:20px;font-weight:700;color:#f7c13a;">Boss Grid</div>
          <div style="font-size:12px;color:#9ca3af;margin-top:2px;">Official Order Receipt</div>
        </td>
      </tr>
      <tr>
        <td style="padding:24px;">
          <p style="margin:0 0 14px;font-size:15px;">Hi ${escapeHtml(buyerName)},</p>
          <p style="margin:0 0 20px;font-size:14px;color:#d1d5db;line-height:1.5;">
            Your order <strong>${escapeHtml(orderRef)}</strong> has been completed. Thank you for trading safely on Boss Grid.
          </p>
          <table role="presentation" width="100%" cellspacing="0" cellpadding="8" style="background:#0b0e12;border:1px solid #242b38;border-radius:10px;font-size:14px;">
            <tr><td style="color:#9ca3af;">Order ID</td><td align="right" style="font-weight:700;">${escapeHtml(orderRef)}</td></tr>
            <tr><td style="color:#9ca3af;">Listing Token</td><td align="right" style="font-family:monospace;">${escapeHtml(token)}</td></tr>
            <tr><td style="color:#9ca3af;">Item</td><td align="right">${escapeHtml(listingName)}</td></tr>
            <tr><td style="color:#9ca3af;">Date</td><td align="right">${escapeHtml(dateText)}</td></tr>
            <tr><td style="color:#9ca3af;">Status</td><td align="right" style="color:#34d399;font-weight:700;">Completed</td></tr>
            <tr>
              <td style="border-top:1px solid #242b38;padding-top:12px;color:#f3f4f6;font-weight:700;">Total Paid</td>
              <td align="right" style="border-top:1px solid #242b38;padding-top:12px;color:#f7c13a;font-size:17px;font-weight:700;">${escapeHtml(amountText)}</td>
            </tr>
          </table>
          <p style="margin:20px 0 0;font-size:13px;color:#9ca3af;line-height:1.5;">
            Keep this receipt for your records. Need help? Reply to this email or contact
            <a href="mailto:support@bossgrid.in" style="color:#f7c13a;">support@bossgrid.in</a>.
          </p>
        </td>
      </tr>
      <tr>
        <td style="padding:14px 24px;border-top:1px solid #242b38;font-size:11px;color:#6b7280;text-align:center;">
          Boss Grid · Cybernetic Crusaders Labs · market.bossgrid.in
        </td>
      </tr>
    </table>
  </body>
</html>`;

  return { subject, html, text };
}

/**
 * Low-level sender using Resend API. Safe no-op when RESEND_API_KEY is unset.
 * @param {{ from: string, to: string, replyTo?: string, subject: string, html: string, text: string }} msg
 * @param {ReturnType<typeof import('./config.mjs').loadConfig>} config
 * @param {typeof fetch} [fetchImpl]
 */
export async function sendEmail(msg, config, fetchImpl = fetch) {
  const apiKey = config?.email?.resendApiKey ?? '';
  if (!apiKey) {
    return { ok: false, skipped: true, reason: 'RESEND_API_KEY is not configured.' };
  }
  const to = String(msg.to ?? '').trim();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to)) {
    return { ok: false, skipped: true, reason: 'Invalid recipient email.' };
  }
  const payload = {
    from: msg.from,
    to: [to],
    subject: msg.subject,
    html: msg.html,
    text: msg.text,
    ...(msg.replyTo ? { reply_to: msg.replyTo } : {}),
  };
  const res = await fetchImpl(RESEND_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    return { ok: false, status: res.status, error: String(body?.message ?? 'Email delivery failed.') };
  }
  return { ok: true, id: body?.id ?? null };
}

/**
 * Sends a receipt from receipt@bossgrid.in when an order completes.
 * @param {{ order: { legacyId: number, token?: string, amount?: number }, buyer: { email?: string, name?: string }, listing?: { name?: string } | null }} data
 * @param {ReturnType<typeof import('./config.mjs').loadConfig>} config
 * @param {typeof fetch} [fetchImpl]
 */
export async function sendOrderReceipt(data, config, fetchImpl = fetch) {
  const { subject, html, text } = buildReceiptEmail({
    orderId: data.order.legacyId,
    token: data.order.token ?? '',
    amount: data.order.amount ?? 0,
    buyerName: data.buyer?.name ?? '',
    listingName: data.listing?.name ?? '',
    completedAt: new Date(),
  });
  return sendEmail(
    {
      from: config?.email?.receiptFrom || 'Boss Grid <receipt@bossgrid.in>',
      to: data.buyer?.email ?? '',
      replyTo: config?.email?.replyTo || 'support@bossgrid.in',
      subject,
      html,
      text,
    },
    config,
    fetchImpl,
  );
}
