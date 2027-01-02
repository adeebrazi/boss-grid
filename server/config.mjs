// Server configuration loader — validates env vars without ever returning or logging secret values.

const DEFAULT_PORT = 8788;
const DEFAULT_HOST = '127.0.0.1';
const DEFAULT_SESSION_MAX_DAYS = 14;

/** @param {Record<string, string | undefined>} [env] */
export function loadConfig(env = process.env) {
  const port = Number(env.PORT ?? DEFAULT_PORT);
  const maxDays = Number(env.AUTH_SESSION_MAX_DAYS ?? DEFAULT_SESSION_MAX_DAYS);
  const corsOrigins = String(env.CORS_ORIGINS ?? 'http://localhost:5173')
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s && s !== '*'); // never permit wildcard origin alongside credentials
  const ownerEmails = String(env.OWNER_EMAILS ?? '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);

  return Object.freeze({
    host: env.HOST?.trim() || DEFAULT_HOST,
    port: Number.isInteger(port) && port > 0 && port < 65536 ? port : DEFAULT_PORT,
    nodeEnv: env.NODE_ENV?.trim() || 'development',
    corsOrigins: Object.freeze(corsOrigins),
    mongodb: Object.freeze({
      uri: env.MONGODB_URI?.trim() || '',
      dbName: env.MONGODB_DB?.trim() || 'boss_grid',
    }),
    cloudinary: Object.freeze({
      cloudName: env.CLOUDINARY_CLOUD_NAME?.trim() || '',
      apiKey: env.CLOUDINARY_API_KEY?.trim() || '',
      apiSecret: env.CLOUDINARY_API_SECRET?.trim() || '',
      folderPrefix: (env.CLOUDINARY_FOLDER_PREFIX?.trim() || 'bossgrid').replace(/^\/+|\/+$/g, ''),
    }),
    encryption: Object.freeze({
      keyBase64: env.FIELD_ENCRYPTION_KEY?.trim() || '',
      keyVersion: env.FIELD_ENCRYPTION_KEY_VERSION?.trim() || 'v1',
    }),
    auth: Object.freeze({
      sessionSecret: env.AUTH_SESSION_SECRET?.trim() || '',
      sessionMaxDays: Number.isFinite(maxDays) && maxDays > 0 && maxDays <= 90 ? maxDays : DEFAULT_SESSION_MAX_DAYS,
      googleClientId: env.GOOGLE_OAUTH_CLIENT_ID?.trim() || '',
      googleClientSecret: env.GOOGLE_OAUTH_CLIENT_SECRET?.trim() || '',
      turnstileSecret: env.TURNSTILE_SECRET_KEY?.trim() || '',
      ownerEmails: Object.freeze(ownerEmails),
    }),
    firebase: Object.freeze({
      projectId: env.FIREBASE_PROJECT_ID?.trim() || '',
    }),
    adminGate: Object.freeze({
      pin: env.ADMIN_GATE_PIN?.trim() || '',
      secret: env.ADMIN_GATE_SECRET?.trim() || '',
    }),
    email: Object.freeze({
      resendApiKey: env.RESEND_API_KEY?.trim() || '',
      receiptFrom: env.RECEIPT_FROM_EMAIL?.trim() || 'Boss Grid <receipt@bossgrid.in>',
      ordersFrom: env.ORDERS_FROM_EMAIL?.trim() || 'Boss Grid <orders@bossgrid.in>',
      supportFrom: env.SUPPORT_FROM_EMAIL?.trim() || 'Boss Grid <support@bossgrid.in>',
      salesFrom: env.SALES_FROM_EMAIL?.trim() || 'Boss Grid <sales@bossgrid.in>',
      replyTo: env.REPLY_TO_EMAIL?.trim() || 'support@bossgrid.in',
    }),
    smtp: Object.freeze({
      host: env.SMTP_HOST?.trim() || '',
      port: Number(env.SMTP_PORT ?? 465) || 465,
      user: env.SMTP_USER?.trim() || '',
      password: env.SMTP_PASSWORD?.trim() || '',
      replyTo: env.REPLY_TO_EMAIL?.trim() || '',
    }),
  });
}

/**
 * Redacted readiness report — safe to return from /health without exposing any credential or URI.
 * @param {ReturnType<typeof loadConfig>} config
 */
export function readinessSummary(config) {
  return {
    mongodbConfigured: Boolean(config.mongodb.uri && config.mongodb.dbName),
    cloudinaryConfigured: Boolean(config.cloudinary.cloudName && config.cloudinary.apiKey && config.cloudinary.apiSecret),
    encryptionConfigured: Boolean(config.encryption.keyBase64),
    authConfigured: Boolean(config.auth.sessionSecret),
    googleOAuthConfigured: Boolean(config.auth.googleClientId && config.auth.googleClientSecret),
    turnstileConfigured: Boolean(config.auth.turnstileSecret),
    firebaseConfigured: Boolean(config.firebase.projectId),
    adminGateConfigured: Boolean(/^\d{6}$/.test(config.adminGate.pin) && config.adminGate.secret.length >= 16),
    emailConfigured: Boolean(config.email.resendApiKey),
    smtpConfigured: Boolean(config.smtp.host && config.smtp.user && config.smtp.password),
  };
}
