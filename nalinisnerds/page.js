for (const [id, entries] of Object.entries(reviews)) {
  const section = document.getElementById(id);
  for (const entry of entries) {
    if (entry.approved !== true || !entry.quote.trim()) continue;
    const card = document.createElement('blockquote');
    card.textContent = '“' + entry.quote + '”';
    const source = document.createElement('cite');
    if (id === 'victory') {
      source.textContent = entry.author + ' · Google review of Victory Prep Tutors';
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

function inquiryData() {
  const data = new FormData(form);
  data.set('subjects', data.getAll('subjects').join(', '));
  return data;
}

document.getElementById('email-draft').addEventListener('click', event => {
  const data = inquiryData();
  const lines = [];
  for (const [key, value] of data) {
    if (value && !key.startsWith('_')) lines.push(key + ' — ' + value);
  }
  event.currentTarget.href = document.querySelector('#join a').href
    + '?subject=' + encodeURIComponent(data.get('_subject'))
    + '&body=' + encodeURIComponent(lines.join('\r\n'));
});

form.addEventListener('submit', event => {
  event.preventDefault();
  const button = form.querySelector('button');
  if (button.disabled) return;
  const status = document.getElementById('status');
  const request = new XMLHttpRequest();

  function finish(confirmed) {
    button.disabled = false;
    button.textContent = 'Let’s nerd out!';
    if (confirmed) {
      form.reset();
      status.textContent = "You're one step closer to becoming an academic weapon! Thanks for reaching out. I'll be in touch soon.";
    } else {
      status.replaceChildren('Delivery unconfirmed. Your answers are still here. Try again or use the email link above to send them to ', document.querySelector('#join a').cloneNode(true));
    }
  }

  try {
    request.open('POST', form.action);
    request.timeout = 10000;
    request.responseType = 'json';
    request.setRequestHeader('Accept', 'application/json');
    request.onload = () => finish(request.status >= 200 && request.status < 300
      && [true, 'true'].includes(request.response?.success));
    request.onerror = request.ontimeout = request.onabort = () => finish(false);
    button.disabled = true;
    button.textContent = 'Sending…';
    status.textContent = 'Waiting for confirmation (up to 10 seconds).';
    // Native form encoding avoids the extra cross-origin JSON preflight.
    request.send(inquiryData());
  } catch {
    finish(false);
  }
});
