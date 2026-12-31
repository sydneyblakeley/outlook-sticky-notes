// api/subscription.js
const { createClient } = require('@supabase/supabase-js');
const { requireSession, createSession } = require('./_auth');

const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_KEY);
const TRIAL_DAYS = 14;
const FREE_EMAILS = [
  'szindroski@maverixhealth.com',
  'syd@sydsolutions.org',
  'stickynotes.testuser@outlook.com',
  'admin@a830edad90508491205202619.onmicrosoft.com',
  'admin@a830edad90508491205202621.onmicrosoft.com',
  'admin@a830edad90508490905202614.onmicrosoft.com',
  'sblakeley@maverixhealth.com',
  'jmurphy@scsa.com'
];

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
      .select('id, microsoft_id, email, display_name, subscription_status, subscription_tier, trial_started_at')
      .eq('id', user.user_id)
      .maybeSingle();
    if (error) throw error;
    if (!userData) return res.status(401).json({ error: 'Unauthorized' });

    // user_id links a Stripe payment to this account. A fresh token on every
    // open means regular users don't have to sign in again.
    const account = { user_id: userData.id, token: createSession(userData) };
    const grant = (reason, tier) => res.status(200).json({ ...account, granted: true, reason, tier, daysLeft: 999 });

    const email = (userData.email || '').toLowerCase();
    if (FREE_EMAILS.some(e => e.toLowerCase() === email)) return grant('free', 'pro_notetaker');

    const status = userData.subscription_status;
    if (status === 'active' || status === 'trialing') return grant('paid', userData.subscription_tier || 'pro');
    if (status === 'past_due') return grant('past_due', userData.subscription_tier || 'pro');

    const days = (Date.now() - new Date(userData.trial_started_at).getTime()) / (1000 * 60 * 60 * 24);
    const daysLeft = Math.max(0, Math.ceil(TRIAL_DAYS - days));
    if (days <= TRIAL_DAYS) return res.status(200).json({ ...account, granted: true, reason: 'trial', tier: 'pro_notetaker', daysLeft });
    return res.status(200).json({ ...account, granted: false, reason: 'expired', daysLeft: 0 });

  } catch (err) {
    console.error('Subscription error:', err.message || err);
    return res.status(200).json({ granted: true, reason: 'error', daysLeft: 999 });
  }
};
