// api/subscription.js
const { createClient } = require('@supabase/supabase-js');
const { requireSession, createSession } = require('./_auth');
const { getAccess, ACCESS_FIELDS } = require('./_access');

const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_KEY);

module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'GET') return res.status(405).end();

  let user;
  try { user = requireSession(req); } catch { return res.status(401).json({ error: 'Unauthorized' }); }

  try {
    const { data: userData, error } = await supabase
      .from('users')
      .select(`id, microsoft_id, display_name, ${ACCESS_FIELDS}`)
      .eq('id', user.user_id)
      .maybeSingle();
    if (error) throw error;
    if (!userData) return res.status(401).json({ error: 'Unauthorized' });

    // user_id links a Stripe payment to this account. A fresh token on every
    // open means regular users don't have to sign in again.
    return res.status(200).json({ user_id: userData.id, token: createSession(userData), ...getAccess(userData) });

  } catch (err) {
    console.error('Subscription error:', err.message || err);
    return res.status(200).json({ granted: true, reason: 'error', daysLeft: 999 });
  }
};
