for (const [id, entries] of Object.entries(reviews)) {
  const section = document.getElementById(id);
  for (const entry of entries) {
    if (entry.approved !== true || !entry.quote.trim()) continue;
    const card = document.createElement('blockquote');
    card.textContent = '“' + entry.quote + '”';
    const source = document.createElement('cite');
    if (id === 'victory') {
      source.textContent = entry.author + ' · Google review of Victory Prep Tutors';
      if (entry.url?.startsWith('https://')) {
        const link = document.createElement('a');
        link.href = entry.url;
        link.textContent = 'Reviewer’s Google profile ↗';
        source.append(' · ', link);
      }
    } else {
      source.textContent = [entry.parent, entry.subject, entry.grade].filter(Boolean).join(' · ');
    }
    if (entry.quote.length > 600) {
      const toggle = document.createElement('button');
      toggle.type = 'button';
      toggle.className = 'read-more';
      const preview = entry.quote.split('\n')[0];
      const text = document.createElement('span');
      function show(expanded) {
        text.textContent = expanded ? '“' + entry.quote + '”' : '“' + preview + '…”';
        toggle.textContent = expanded ? 'Show less ↑' : 'Read full review ↓';
        toggle.setAttribute('aria-expanded', String(expanded));
      }
      show(false);
      toggle.onclick = () => {
        const collapse = toggle.getAttribute('aria-expanded') === 'true';
        show(!collapse);
        if (collapse) card.scrollIntoView({ block: 'nearest' });
      };
      card.replaceChildren(text, toggle);
    }
    card.append(source);
    section.append(card);
    section.hidden = false;
  }
}

const form = document.querySelector('form');
const subjects = Array.from(document.querySelectorAll('#topics summary'), el => el.lastChild.textContent.trim());
for (const subject of [...subjects, 'Other']) {
  const label = document.createElement('label');
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.name = 'subjects';
  input.value = subject;
  label.append(input, subject);
  form.querySelector('fieldset').append(label);
}

form.addEventListener('submit', async event => {
  event.preventDefault();
  const button = form.querySelector('button');
  if (button.disabled) return;
  const status = document.getElementById('status');
  const data = new FormData(form);
  data.set('subjects', data.getAll('subjects').join(', '));
  button.disabled = true;
  status.textContent = 'Sending your inquiry…';
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25000);
  try {
    const response = await fetch(form.action, {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify(Object.fromEntries(data)),
      signal: controller.signal
    });
    if (!response.ok) throw Error();
    const result = await response.json();
    if (result.success !== true && result.success !== 'true') throw Error();
    form.reset();
    status.textContent = "You're one step closer to becoming an academic weapon! Thanks for reaching out. I'll be in touch soon.";
  } catch {
    status.replaceChildren('I couldn’t confirm your submission. Please retry or email ', document.querySelector('#join a').cloneNode(true));
  } finally {
    clearTimeout(timer);
    button.disabled = false;
  }
});
