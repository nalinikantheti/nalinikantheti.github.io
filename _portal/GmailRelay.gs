// Standalone Google Apps Script. Set GMAIL_RELAY_SECRET in Script Properties.
function doPost(e) {
  const props = PropertiesService.getScriptProperties();
  const secret = props.getProperty("GMAIL_RELAY_SECRET");
  if (!secret || secret.length < 40) throw Error("Missing secret");
  const {payload, signature} = JSON.parse(e.postData.contents);
  const expected = Utilities.base64Encode(
    Utilities.computeHmacSha256Signature(payload, secret, Utilities.Charset.UTF_8)
  );
  if (typeof signature !== "string" || signature.length !== expected.length) throw Error("Denied");
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ signature.charCodeAt(i);
  if (diff) throw Error("Denied");
  const m = JSON.parse(payload);
  if (!Number.isFinite(m.at) || Math.abs(Date.now() - m.at) > 300000 ||
      !/^[a-f0-9-]{36}$/.test(m.id) || !/^[^,;@\s]+@[^,;@\s]+$/.test(m.to) ||
      /[\r\n]/.test(m.subject)) throw Error("Invalid message");
  const lock = LockService.getScriptLock();
  lock.waitLock(8000);
  try {
    const key = "sent-" + m.id;
    if (!props.getProperty(key)) {
      MailApp.sendEmail({to:m.to, subject:m.subject, body:m.text, htmlBody:m.html, name:"Nalini’s Nerds"});
      props.setProperty(key, String(Date.now()));
      const saved = props.getProperties();
      for (const k of Object.keys(saved)) {
        if (k.startsWith("sent-") && Number(saved[k]) < Date.now()-86400000) props.deleteProperty(k);
      }
    }
  } finally {
    lock.releaseLock();
  }
  return ContentService.createTextOutput(JSON.stringify({id:m.id})).setMimeType(ContentService.MimeType.JSON);
}
