import re, sys
from pathlib import Path

path = Path('src/components/AppointmentModal.jsx')
if not path.exists():
    sys.exit('Run this from the chexray-frontend folder. Nothing was changed.')
old = path.read_text(encoding='utf-8')
new = old

def stop(what):
    sys.exit(what + ' not found. Nothing was changed.')

if 'const [showAll' not in new:
    new, n = re.subn(r'^([ \t]*)const \[attach, setAttach\] = useState\(false\);',
        lambda m: m[0] + '\n' + m[1] + 'const [showAll, setShowAll] = useState(false);',
        new, flags=re.M)
    if n != 1: stop('attach line')

MEMO = """const matchingDoctors = useMemo(
    () =>
      showAll
        ? registeredDoctors.filter((d) => getBackendDoctorId(d) != null)
        : findBookableDoctors(provider, type, registeredDoctors),
    [showAll, provider, type, registeredDoctors]
  );"""
new, n = re.subn(r'const matchingDoctors = useMemo\(.*?\]\s*\);',
    lambda m: MEMO, new, flags=re.S)
if n != 1: stop('matchingDoctors')

BUTTON = """{registeredDoctors.length > 0 && (
  <button
    type="button"
    className="provider-discovery__book-button"
    onClick={() => setShowAll(true)}
  >
    Book with another registered doctor
  </button>
)}"""
if 'Book with another registered doctor' not in new:
    close = re.compile(
        r'^([ \t]*)<button\s+type="button"\s+className="appointment-modal__secondary"'
        r'\s+onClick=\{onClose\}\s*>\s*Close\s*</button>', re.M)
    new, n = close.subn(
        lambda m: '\n'.join(m[1] + l for l in BUTTON.split('\n')) + '\n' + m[0], new)
    if n != 1: stop('Close button')

if new == old:
    sys.exit('The button is already in this file. Nothing was changed.')
path.with_name(path.name + '.bak3').write_text(old, encoding='utf-8')
path.write_text(new, encoding='utf-8')
print('Updated', path)