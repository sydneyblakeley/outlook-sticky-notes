// api/_access.js
// Decides what a user can use. Shared so the plan shown in the add-in and the
// plan enforced by the server can't drift apart.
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

const ACCESS_FIELDS = 'email, subscription_status, subscription_tier, trial_started_at';

// tier is 'pro_notetaker' (includes Fireflies import) or 'pro'.
function getAccess(user) {
  const email = (user.email || '').toLowerCase();
  if (FREE_EMAILS.some(e => e.toLowerCase() === email)) {
    return { granted: true, reason: 'free', tier: 'pro_notetaker', daysLeft: 999 };
  }

  const days = (Date.now() - new Date(user.trial_started_at).getTime()) / (1000 * 60 * 60 * 24);
  const inTrial = days <= TRIAL_DAYS;

  const status = user.subscription_status;
  if (['active', 'trialing', 'past_due'].includes(status)) {
    // Subscribing to Pro early doesn't cut the full-access trial short.
    const tier = inTrial ? 'pro_notetaker' : (user.subscription_tier || 'pro');
    return { granted: true, reason: status === 'past_due' ? 'past_due' : 'paid', tier, daysLeft: 999 };
  }

  if (inTrial) {
    return { granted: true, reason: 'trial', tier: 'pro_notetaker', daysLeft: Math.max(0, Math.ceil(TRIAL_DAYS - days)) };
  }
  return { granted: false, reason: 'expired', daysLeft: 0 };
}

module.exports = { getAccess, ACCESS_FIELDS };
