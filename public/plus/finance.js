export function adminPage(data, { money, metric, date, action, esc }) {
  const complimentary = data.orders.filter(
    (o) => o.status === 'complimentary',
  ).length;
  return `<div class="eyebrow">Private administration · Test data</div><h2>Membership activity</h2>
 <div class="grid section">
 ${metric('Gross sales', money(data.gross))}
 ${metric('Complimentary activations', complimentary)}
 ${metric('Refunds', money(data.refunds))}
 ${metric('After refunds, costs and fees', money(data.net))}
 ${metric('Estimated reserve · ' + data.percentage + '%', money(data.reserve))}
 ${metric('Secured prize funds', money(data.secured))}
 </div>
 <div class="split"><div><form class="panel" id="codes"><h3>Create a limited code</h3>
 <p>Assign a code to specific verified account IDs. Use learner or checkout in this preview.</p>
 <label>Private code<input type="password" autocomplete="new-password" name="code" minlength="7" maxlength="64" required></label>
 <label>Account IDs, separated by commas<input name="users" required></label>
 <label>Maximum uses<input type="number" name="limit" required min="1" max="100" value="1"></label>
 <label>Expires in your local time<input type="datetime-local" name="expires" required></label>
 <div class="actions"><button class="btn primary">Create code</button></div></form>
 <div class="panel"><h3>Access codes</h3>${data.codes.map((c) => `<div class="entry row"><div>${esc(c.accounts)} · ${c.used}/${c.max_uses} used<small>${c.id.slice(0, 8)} · Expires ${date(c.expires)}</small></div>${c.disabled ? 'Disabled' : c.expires <= Date.now() ? 'Expired' : action('disable:' + c.id, 'Disable')}</div>`).join('') || '<p>No codes yet.</p>'}</div></div>
 <form class="panel" id="finance"><h3>Prize reserve</h3><p>Apply an approved percentage to positive net proceeds. All figures here are simulations.</p>
 <label>Operating costs (USD)<input type="number" step="0.01" min="0" required name="costs" value="${data.costs / 100}"></label>
 <label>Processing charges (USD)<input type="number" step="0.01" min="0" name="fees" required value="${data.fees / 100}"></label>
 <label>Allocation (%)<input type="number" min="0" max="100" required name="percentage" value="${data.percentage}"></label>
 <label><input type="checkbox" name="approved" required> I approve this test allocation.</label>
 <div class="actions"><button class="btn primary">Save allocation</button></div></form></div>
 <h2 class="section">Order history</h2><div class="panel">${data.orders.map((o) => `<div class="entry row"><div>${money(o.amount)} · ${o.status}<small>${o.id.slice(0, 8)} · ${date(o.created)}</small></div>${o.status === 'paid' ? action('refund:' + o.id, 'Refund test order') : ''}</div>`).join('') || '<p>No orders yet.</p>'}</div>`;
}
