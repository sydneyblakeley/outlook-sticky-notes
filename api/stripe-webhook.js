// api/stripe-webhook.js
const { createClient } = require('@supabase/supabase-js');
const stripe = require('stripe')(process.env.STRIPE_SECRET_KEY);

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_KEY
);

async function getRawBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', chunk => chunks.push(chunk));
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

// Pro is $4/month or $40/year; Pro + Notetaker is $7/month or $70/year.
// Update these amounts (in cents) if the prices ever change.
function getTier(price) {
  return [700, 7000].includes(price?.unit_amount) ? 'pro_notetaker' : 'pro';
}

// Supabase returns errors instead of throwing them. Throwing here makes the
// webhook answer 500, so Stripe shows the failure and retries it.
async function updateUser(changes, column, value) {
  const { data, error } = await supabase.from('users').update(changes).eq(column, value).select('id');
  if (error) throw error;
  return data.length;
}

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end();

  const sig = req.headers['stripe-signature'];
  const rawBody = await getRawBody(req);

  let event;
  try {
    event = stripe.webhooks.constructEvent(rawBody, sig, process.env.STRIPE_WEBHOOK_SECRET);
  } catch (err) {
    return res.status(400).json({ error: `Webhook Error: ${err.message}` });
  }

  const session = event.data.object;

  try {
    switch (event.type) {
      case 'checkout.session.completed': {
        // Set by the add-in when it opens the payment page, so the payment
        // reaches the right account even if a different email was used to pay.
        const userId = session.client_reference_id;
        if (!userId) throw new Error(`Checkout ${session.id} has no client_reference_id`);
        const items = await stripe.checkout.sessions.listLineItems(session.id, { limit: 1 });
        const updated = await updateUser({
          stripe_customer_id: session.customer,
          subscription_status: 'active',
          subscription_tier: getTier(items.data[0]?.price)
        }, 'id', userId);
        if (!updated) throw new Error(`Checkout ${session.id} matched no user`);
        break;
      }
      case 'customer.subscription.updated': {
        await updateUser({
          subscription_status: session.status,
          subscription_tier: getTier(session.items?.data?.[0]?.price)
        }, 'stripe_customer_id', session.customer);
        break;
      }
      case 'customer.subscription.deleted': {
        await updateUser({ subscription_status: 'canceled', subscription_tier: null }, 'stripe_customer_id', session.customer);
        break;
      }
      case 'invoice.payment_failed': {
        await updateUser({ subscription_status: 'past_due' }, 'stripe_customer_id', session.customer);
        break;
      }
    }
    return res.status(200).json({ received: true });
  } catch (err) {
    console.error('Stripe webhook error:', err.message || err);
    return res.status(500).json({ error: 'Internal error' });
  }
};
