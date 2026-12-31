// api/settings.js
// Saves and retrieves user settings including Fireflies API key

const { createClient } = require('@supabase/supabase-js');
const { requireSession } = require('./_auth');

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_KEY
);

module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  if (req.method === 'OPTIONS') return res.status(200).end();

  let user;
  try { user = requireSession(req); } catch { return res.status(401).json({ error: 'Unauthorized' }); }

  // GET — retrieve user settings
  if (req.method === 'GET') {
    try {
      const { data, error } = await supabase
        .from('users')
        .select('fireflies_api_key')
        .eq('id', user.user_id)
        .maybeSingle();

      if (error) throw error;

      return res.status(200).json({
        // Never send the key itself back; the add-in only needs to know it exists.
        has_fireflies: !!data?.fireflies_api_key
      });
    } catch(err) {
      console.error('Settings error:', err.message || err);
      return res.status(500).json({ error: 'Failed to retrieve settings' });
    }
  }

  // POST — save user settings
  if (req.method === 'POST') {
    const { fireflies_api_key } = req.body || {};

    try {
      const { error } = await supabase
        .from('users')
        .update({ fireflies_api_key: fireflies_api_key || null })
        .eq('id', user.user_id)
        .select('id')
        .single();

      if (error) throw error;

      return res.status(200).json({ success: true });
    } catch(err) {
      console.error('Settings error:', err.message || err);
      return res.status(500).json({ error: 'Failed to save settings' });
    }
  }

  return res.status(405).json({ error: 'Method not allowed' });
};
