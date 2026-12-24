// ล็อกอินและเซสชัน

const GOOGLE_CLIENT_ID = '531566331761-fptcg4ikj0b1aleh0qtgedsp5c7njdl1.apps.googleusercontent.com'; // ต้องตรงกับ docs/js/config.js
const SCHOOL_DOMAIN = 'klubpet.ac.th';
const SESSION_SECONDS = 6 * 60 * 60;

function loginGoogle(idToken) {
  const email = verifyGoogleToken(idToken);
  const user = { email, role: email === getSetting('teacher_email').toLowerCase() ? 'teacher' : 'student' };
  const token = Utilities.getUuid() + Utilities.getUuid();
  CacheService.getScriptCache().put('session_' + token, JSON.stringify(user), SESSION_SECONDS);
  return { token, user };
}

// กูเกิลตรวจลายเซ็นให้ ที่เหลือเราตรวจเอง
function verifyGoogleToken(idToken) {
  const res = UrlFetchApp.fetch('https://oauth2.googleapis.com/tokeninfo', {
    method: 'post',
    payload: { id_token: String(idToken) },
    muteHttpExceptions: true,
  });
  if (res.getResponseCode() >= 500) throw new Error('tokeninfo ' + res.getResponseCode());
  if (res.getResponseCode() !== 200) throw userError('ล็อกอินไม่สำเร็จ ลองใหม่อีกครั้ง');

  const claims = JSON.parse(res.getContentText());
  const valid = GOOGLE_CLIENT_ID !== ''
    && claims.aud === GOOGLE_CLIENT_ID
    && ['accounts.google.com', 'https://accounts.google.com'].includes(claims.iss)
    && Number(claims.exp) * 1000 > Date.now()
    && String(claims.email_verified) === 'true';
  if (!valid) throw userError('ล็อกอินไม่สำเร็จ ลองใหม่อีกครั้ง');
  if (claims.hd !== SCHOOL_DOMAIN) throw userError('ใช้ได้เฉพาะอีเมลของโรงเรียน');
  return claims.email.toLowerCase();
}

function requireUser(token) {
  const saved = CacheService.getScriptCache().get('session_' + token);
  if (!saved) throw userError('หมดเวลาใช้งาน กรุณาล็อกอินใหม่');
  return JSON.parse(saved);
}
