// api/auth/login.js
// Exchanges a verified Microsoft ID token for a Sticky Notes session.
const { createClient } = require('@supabase/supabase-js');
const { verifyMicrosoftToken, createSession } = require('../_auth');

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_KEY
);

// The trial began when the add-in was first opened, which can be before the
// first sign-in. Never accept a date in the future.
function trialStartFrom(value) {
  const t = Date.parse(value || '');
  return new Date(Number.isNaN(t) ? Date.now() : Math.min(t, Date.now())).toISOString();
}

module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const { id_token, trial_started_at } = req.body || {};
  if (typeof id_token !== 'string') return res.status(400).json({ error: 'Missing token' });

  let account;
  try {
    account = await verifyMicrosoftToken(id_token);
  } catch (err) {
    console.error('Microsoft token rejected:', err.message);
    return res.status(401).json({ error: 'Microsoft sign-in could not be verified' });
  }

  try {
    const { data: existing, error: findError } = await supabase
      .from('users').select('id').eq('microsoft_id', account.microsoft_id).maybeSingle();
    if (findError) throw findError;

    const contact = { email: account.email, display_name: account.display_name };
    const save = existing
      ? supabase.from('users').update(contact).eq('id', existing.id)
      : supabase.from('users').insert({
          microsoft_id: account.microsoft_id,
          ...contact,
          trial_started_at: trialStartFrom(trial_started_at),
          subscription_status: 'trial',
          subscription_tier: 'trial'
        });
    const { data: user, error: saveError } = await save.select('id, microsoft_id, email, display_name').single();
    if (saveError) throw saveError;

    return res.status(200).json({ token: createSession(user) });
  } catch (err) {
    console.error('Login error:', err.message || err);
    return res.status(500).json({ error: 'Sign-in failed' });
  }
};
