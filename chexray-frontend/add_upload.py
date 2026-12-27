import re, sys
from pathlib import Path

path = Path('src/components/AppointmentModal.jsx')
if not path.exists():
    sys.exit('Run this from the chexray-frontend folder. Nothing was changed.')
old = path.read_text(encoding='utf-8')
if 'setUploaded' in old:
    sys.exit('The upload option is already there. Nothing was changed.')

def edit(text, target, new, where):
    pattern = re.compile(r'^([ \t]*)(' + re.escape(target) + r')', re.M)
    if len(pattern.findall(text)) != 1:
        sys.exit(f'"{target}" not found exactly once. Nothing was changed.')
    def swap(m):
        block = '\n'.join(m[1] + l if l else '' for l in new.split('\n'))
        if where == 'after':
            return m[0] + '\n' + block
        if where == 'before':
            return block + '\n' + m[0]
        return block
    return pattern.sub(swap, text)

FIELD = """<div className="appointment-modal__field">
  <label htmlFor="appointment-report">Upload your downloaded report (.txt, optional)</label>
  <input
    id="appointment-report"
    type="file"
    accept=".txt,text/plain"
    disabled={busy}
    onChange={async (e) => {
      const input = e.target;
      const file = input.files[0];
      setUploaded(null);
      setError('');
      if (!file) return;
      if (!/\\.txt$/i.test(file.name) || file.size > 200000) {
        input.value = '';
        setError('Please choose a .txt report smaller than 200 KB.');
        return;
      }
      setUploaded({ name: file.name, text: await file.text() });
    }}
  />
  {uploaded && (
    <p className="appointment-modal__muted">
      {uploaded.name} will be sent to the doctor you book.
    </p>
  )}
</div>"""

new = edit(old, 'const [attach, setAttach] = useState(false);',
           'const [uploaded, setUploaded] = useState(null);', 'after')
new = edit(new, 'predictions: attach ? saved.predictions : [],',
           'predictions: attach && !uploaded ? saved.predictions : [],', 'replace')
new = edit(new, "report: attach ? saved.report : '',",
           "report: uploaded ? uploaded.text : attach ? saved.report : '',", 'replace')
new = edit(new, '{saved ? (', FIELD, 'before')

path.with_name(path.name + '.bak4').write_text(old, encoding='utf-8')
path.write_text(new, encoding='utf-8')
print('Updated', path)