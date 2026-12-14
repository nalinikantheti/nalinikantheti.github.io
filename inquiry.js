// Use standard form encoding and one readable message for both FormSubmit forms.
function buildInquiry(form) {
  const fields = new FormData(form);
  const labels = {
    name: 'Name', email: 'Email', phone: 'Phone', contact: 'Preferred contact',
    level: 'Grade level', subjects: 'Subjects', format: 'Tutoring format',
    setting: 'Session preference', message: 'Goals', source: 'Heard about us via',
    referral: 'Referral details', availability: 'Availability',
    type: 'Request type', date: 'Ideal date', location: 'Location', details: 'Request details'
  };
  const lines = [];
  for (const key of new Set(fields.keys())) {
    if (key.startsWith('_')) continue;
    const answer = fields.getAll(key).map(value => value.trim()).filter(Boolean).join(', ');
    if (answer) lines.push((labels[key] || key) + ': ' + answer);
  }
  const name = fields.get('name').trim();
  const email = fields.get('email').trim();
  if (!name || !email || fields.get('_honey')) throw new Error('Invalid inquiry');
  return new URLSearchParams({
    name, email,
    message: lines.join('\r\n'),
    _subject: fields.get('_subject') + ' #' + Date.now().toString(36).toUpperCase(),
    _template: 'table',
    _url: location.origin + location.pathname,
    _honey: ''
  });
}
