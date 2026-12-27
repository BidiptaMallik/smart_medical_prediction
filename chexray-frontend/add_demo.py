import re, sys
from pathlib import Path

COMPONENT = r"""import { useState } from 'react';

export default function DemoBooking({ provider, phone, report, onClose }) {
  const [name, setName] = useState('');
  const [when, setWhen] = useState('');
  const [error, setError] = useState('');
  const [done, setDone] = useState(null);

  function confirm(event) {
    event.preventDefault();
    const date = new Date(when);
    if (!name.trim() || !(date > new Date())) {
      setError('Enter your name and a future date and time.');
      return;
    }
    const booking = { provider, name: name.trim(), when: date.toLocaleString() };
    try {
      const list = JSON.parse(localStorage.getItem('demoAppointments') || '[]');
      localStorage.setItem('demoAppointments', JSON.stringify([...list, booking]));
    } catch {
      // Saving is optional for the demo.
    }
    setDone(booking);
  }

  const notice = (
    <p className="appointment-modal__muted">
      Demo only: {provider} has not been contacted and no report was sent.
      For a real appointment, contact them directly{phone ? ` on ${phone}` : ''}.
    </p>
  );

  if (done) {
    return (
      <div className="appointment-modal__success" role="status">
        <div className="appointment-modal__success-icon">✓</div>
        <h3>Demo appointment confirmed</h3>
        <p>{done.name}, at {done.provider} on {done.when}</p>
        {notice}
        <button type="button" className="appointment-modal__secondary" onClick={onClose}>
          Done
        </button>
      </div>
    );
  }

  return (
    <form className="appointment-modal__form" onSubmit={confirm}>
      {notice}
      <div className="appointment-modal__field">
        <label htmlFor="demo-name">Full name</label>
        <input id="demo-name" value={name} onChange={(e) => setName(e.target.value)} required />
      </div>
      <div className="appointment-modal__field">
        <label htmlFor="demo-when">Preferred date and time</label>
        <input id="demo-when" type="datetime-local" value={when}
          onChange={(e) => setWhen(e.target.value)} required />
      </div>
      {report && (
        <a href={`data:text/plain;charset=utf-8,${encodeURIComponent(
          'AI-generated, not a confirmed diagnosis.\n\n' + report.report)}`}
          download="xray-report.txt">
          Download my report to share
        </a>
      )}
      {error && <p className="appointment-modal__error" role="alert">{error}</p>}
      <div className="appointment-modal__actions">
        <button type="button" className="appointment-modal__secondary" onClick={onClose}>Cancel</button>
        <button type="submit" className="appointment-modal__primary">Confirm demo appointment</button>
      </div>
    </form>
  );
}
"""

folder = Path('src/components')
path = folder / 'AppointmentModal.jsx'
if not path.exists():
    sys.exit('Run this from the chexray-frontend folder. Nothing was changed.')
old = path.read_text(encoding='utf-8')

new, n = re.subn(
    r'<div className="appointment-modal__unavailable">.*?(?=\s*\) : \(\s*<form)',
    lambda m: '<DemoBooking provider={providerName} phone={getPhone(provider)}\n'
              '            report={saved} onClose={onClose} />',
    old, flags=re.S)
if n != 1:
    sys.exit('Unavailable block not found (or already replaced). Nothing was changed.')
new = "import DemoBooking from './DemoBooking';\n" + new

(folder / 'DemoBooking.jsx').write_text(COMPONENT, encoding='utf-8')
path.with_name(path.name + '.bak5').write_text(old, encoding='utf-8')
path.write_text(new, encoding='utf-8')
print('Updated', path, 'and created DemoBooking.jsx')