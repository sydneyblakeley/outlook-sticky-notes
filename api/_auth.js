// api/_auth.js
// Shared sign-in checks. The underscore stops Vercel from publishing this file
// as an endpoint of its own.
const crypto = require('crypto');
const jwt = require('jsonwebtoken');

const CLIENT_ID = '8401ba40-4f2d-4214-8357-8d68d112c9a5';
const KEYS_URL = 'https://login.microsoftonline.com/common/discovery/v2.0/keys';
const GUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

let cachedKeys = [];
let cachedAt = 0;

async function getSigningKey(kid) {
  const find = () => cachedKeys.find(k => k.kid === kid);
  const age = Date.now() - cachedAt;
  if (age > 24 * 60 * 60 * 1000 || (!find() && age > 60 * 1000)) {
    const res = await fetch(KEYS_URL);
    if (!res.ok) throw new Error('Could not load Microsoft signing keys');
    cachedKeys = (await res.json()).keys || [];
    cachedAt = Date.now();
  }
  const key = find();
  if (!key) throw new Error('Unknown signing key');
  return key;
}

// Proves an ID token was issued by Microsoft, for this app, and has not expired.
async function verifyMicrosoftToken(idToken) {
  const decoded = jwt.decode(idToken, { complete: true });
  if (!decoded?.header?.kid || !GUID.test(decoded.payload?.tid || '')) throw new Error('Malformed token');

  const key = await getSigningKey(decoded.header.kid);
  const issuer = `https://login.microsoftonline.com/${decoded.payload.tid}/v2.0`;
  if (key.issuer && key.issuer.replace('{tenantid}', decoded.payload.tid) !== issuer) {
    throw new Error('Signing key does not match issuer');
  }

  const claims = jwt.verify(
    idToken,
    crypto.createPublicKey({ key: { kty: key.kty, n: key.n, e: key.e }, format: 'jwk' }),
    { algorithms: ['RS256'], audience: CLIENT_ID, issuer, clockTolerance: 60 }
  );
  if (!GUID.test(claims.oid || '')) throw new Error('Token has no user ID');

  return {
    // Tenant + object ID never change. Email addresses can, so they are only
    // stored as contact details and never used to look up someone's data.
    microsoft_id: `${claims.tid}.${claims.oid}`,
    email: (claims.preferred_username || '').toLowerCase(),
    display_name: claims.name || ''
  };
}

function createSession(user) {
  return jwt.sign(
    { user_id: user.id, microsoft_id: user.microsoft_id, email: user.email || '', name: user.display_name || '' },
    process.env.JWT_SECRET,
    { algorithm: 'HS256', expiresIn: '60d' }
  );
}

// Accepts only sessions signed by this server. There is no unsigned fallback.
function requireSession(req) {
  const auth = req.headers.authorization || '';
  if (!auth.startsWith('Bearer ')) throw new Error('No token');
  const session = jwt.verify(auth.slice(7), process.env.JWT_SECRET, { algorithms: ['HS256'] });
  if (!session.user_id) throw new Error('Invalid session');
  return session;
}

module.exports = { verifyMicrosoftToken, createSession, requireSession };
