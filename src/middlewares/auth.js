const { createRemoteJWKSet, jwtVerify } = require('jose');
const User = require('../modules/user/user.model');

let jwks = null;
let jwksUrl = null;

function getJWKS() {
  const base = (process.env.BETTER_AUTH_URL || process.env.CLIENT_URL || 'http://localhost:3000').split(',')[0].trim().replace(/\/$/, '');
  const url = `${base}/api/auth/jwks`;
  if (!jwks || jwksUrl !== url) {
    jwks = createRemoteJWKSet(new URL(url));
    jwksUrl = url;
  }
  return { jwks, base };
}

/**
 * Challenge 2: token verification.
 * The client gets a JWT from BetterAuth after login (authClient.token())
 * and sends it as `Authorization: Bearer <token>` on every protected request.
 * We verify the signature against BetterAuth's JWKS, then load the user from
 * MongoDB so role/verification checks always use fresh database values.
 */
async function verifyToken(req, res, next) {
  try {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : null;
    if (!token) return res.status(401).json({ success: false, message: 'Unauthorized: no token provided.' });

    const { jwks: keySet, base } = getJWKS();
    const { payload } = await jwtVerify(token, keySet, {
      issuer: process.env.JWT_ISSUER || base,
      audience: process.env.JWT_AUDIENCE || base,
    });

    let dbUser = null;
    if (payload.email) dbUser = await User.findOne({ email: String(payload.email).toLowerCase() }).lean();
    if (!dbUser && payload.sub) dbUser = await User.findById(payload.sub).lean().catch(() => null);
    if (!dbUser) return res.status(401).json({ success: false, message: 'Unauthorized: user not found.' });

    req.user = { email: dbUser.email, id: String(dbUser._id), role: dbUser.role };
    req.dbUser = dbUser;
    return next();
  } catch (err) {
    return res.status(401).json({ success: false, message: 'Unauthorized: invalid or expired token.' });
  }
}

function requireRole(role) {
  return (req, res, next) => {
    if (!req.dbUser) return res.status(401).json({ success: false, message: 'Unauthorized.' });
    if (req.dbUser.role !== role) {
      return res.status(403).json({ success: false, message: `Forbidden: ${role} access only.` });
    }
    return next();
  };
}

const verifyUser = requireRole('user');
const verifyOperator = requireRole('operator');
const verifyAdmin = requireRole('admin');

// Creating/changing a batch additionally needs an admin-verified operator.
function verifyVerifiedOperator(req, res, next) {
  if (!req.dbUser || req.dbUser.role !== 'operator') {
    return res.status(403).json({ success: false, message: 'Forbidden: operator access only.' });
  }
  if (!req.dbUser.isVerified) {
    return res.status(403).json({
      success: false,
      message: 'Your operator account is waiting for admin verification. You can create batches after you are verified.',
    });
  }
  return next();
}

module.exports = { verifyToken, verifyUser, verifyOperator, verifyAdmin, verifyVerifiedOperator };
