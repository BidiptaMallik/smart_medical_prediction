import DemoBooking from './DemoBooking';
import { useEffect, useMemo, useRef, useState } from 'react';
import { getDoctors, getSlots, bookConsult } from '../api';
import {
  getProviderName,
  getSpecialty,
  getAddress,
  getPhone,
} from '../utils/providerParser';
import './ProviderDiscoveryPage.css';

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

const EMPTY_FORM = {
  name: '',
  age: '',
  sex: 'unspecified',
  email: '',
  phone: '',
  symptoms: '',
};

export default function AppointmentModal({ provider, type, onClose }) {
  const [registeredDoctors, setRegisteredDoctors] = useState([]);
  const [doctorLookupError, setDoctorLookupError] = useState('');
  const [doctorsLoading, setDoctorsLoading] = useState(true);

  const [doctor, setDoctor] = useState(null);
  const [slots, setSlots] = useState([]);
  const [slot, setSlot] = useState('');
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [busy, setBusy] = useState(false);

  const [form, setForm] = useState(() => ({
    ...EMPTY_FORM,
    symptoms: provider
      ? `Preferred ${type === 'hospital' ? 'Hospital' : 'Doctor/Clinic'}: ${getProviderName(provider)}${getAddress(provider) ? ` (${getAddress(provider)})` : ''}`
      : '',
  }));
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState('');
  const [confirmation, setConfirmation] = useState(null);
  const latestRequest = useRef(0);
  const [saved] = useState(() =>
    JSON.parse(sessionStorage.getItem('finalReport') || 'null'));
  const [attach, setAttach] = useState(false);
  const [uploaded, setUploaded] = useState(null);
  const [showAll, setShowAll] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      setDoctorsLoading(true);
      try {
        const res = await getDoctors();
        if (!cancelled) {
          setRegisteredDoctors(unwrapDoctorList(res));
          setDoctorLookupError('');
        }
      } catch (err) {
        if (!cancelled) {
          setDoctorLookupError(
            err.message || 'Could not load registered doctors.'
          );
        }
      } finally {
        if (!cancelled) setDoctorsLoading(false);
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, []);

  const matchingDoctors = useMemo(
    () =>
      showAll
        ? registeredDoctors.filter((d) => getBackendDoctorId(d) != null)
        : findBookableDoctors(provider, type, registeredDoctors),
    [showAll, provider, type, registeredDoctors]
  );

  const matchingSignature = matchingDoctors
    .map((item) => String(getBackendDoctorId(item)))
    .join('|');

  useEffect(() => {
    if (matchingDoctors.length === 1) {
      loadDoctorSlots(matchingDoctors[0]);
    } else {
      latestRequest.current += 1;
      setDoctor(null);
      setSlots([]);
      setSlot('');
      setSlotsLoading(false);
    }
    return () => {
      latestRequest.current += 1;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [matchingSignature]);

  async function loadDoctorSlots(selectedDoctor) {
    const requestNumber = ++latestRequest.current;
    setDoctor(selectedDoctor);
    setSlots([]);
    setSlot('');
    setError('');
    setSlotsLoading(true);

    const doctorId = getBackendDoctorId(selectedDoctor);
    if (doctorId === null || doctorId === undefined || doctorId === '') {
      setSlotsLoading(false);
      setError('This registered doctor does not have a valid booking ID.');
      return;
    }

    try {
      const response = await getSlots(doctorId);
      if (requestNumber !== latestRequest.current) return;

      const returnedSlots = Array.isArray(response)
        ? response
        : Array.isArray(response?.slots)
          ? response.slots
          : [];

      const validSlots = returnedSlots.map(normalizeSlot).filter(Boolean);
      setSlots(validSlots);
      if (validSlots.length > 0) {
        setSlot(validSlots[0]);
      }
    } catch (err) {
      if (requestNumber === latestRequest.current) {
        setError(err.message || 'Could not load available appointment times.');
      }
    } finally {
      if (requestNumber === latestRequest.current) {
        setSlotsLoading(false);
      }
    }
  }

  function updateForm(field, value) {
    setForm((current) => ({ ...current, [field]: value }));
  }

  async function submitAppointment(event) {
    event.preventDefault();

    if (!doctor) {
      setError('Please select a registered doctor.');
      return;
    }
    if (!slot) {
      setError('Please select an available appointment time.');
      return;
    }

    const age = Number(form.age);
    if (!form.name.trim()) {
      setError('Please enter your full name.');
      return;
    }
    if (
      form.age === '' ||
      !Number.isInteger(age) ||
      age < 0 ||
      age > 120
    ) {
      setError('Please enter a valid age.');
      return;
    }
    if (!EMAIL_RE.test(form.email)) {
      setError('Please enter a valid email address.');
      return;
    }
    if (!consent) {
      setError('Please provide consent to submit the appointment.');
      return;
    }

    setBusy(true);
    setError('');

    try {
      const response = await bookConsult({
        payload: {
          patient: {
            ...form,
            name: form.name.trim(),
            email: form.email.trim(),
            age,
          },
          consent: true,
          doctor_id: getBackendDoctorId(doctor),
          slot_start: slot,
          predictions: attach && !uploaded ? saved.predictions : [],
          report: uploaded ? uploaded.text : attach ? saved.report : '',
        },
        image: null,
      });

      setConfirmation(response);
    } catch (err) {
      setError(err.message || 'Appointment booking failed.');
      if (/slot/i.test(err.message || '')) {
        loadDoctorSlots(doctor);
      }
    } finally {
      setBusy(false);
    }
  }

  const providerName = getProviderName(provider);
  const doctorName = doctor ? getDoctorName(doctor) : '';

  return (
    <div
      className="appointment-modal__backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) {
          onClose();
        }
      }}
    >
      <section
        className="appointment-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="appointment-modal-title"
      >
        <div className="appointment-modal__header">
          <div>
            <span className="provider-discovery__eyebrow mono">
              APPOINTMENT
            </span>
            <h2 id="appointment-modal-title">
              {confirmation ? 'Appointment Submitted' : 'Book an Appointment'}
            </h2>
          </div>

          {!busy && (
            <button
              type="button"
              className="appointment-modal__close"
              onClick={onClose}
              aria-label="Close appointment popup"
            >
              ×
            </button>
          )}
        </div>

        <div className="appointment-modal__provider">
          <strong>{providerName}</strong>
          {getAddress(provider) && <span>{getAddress(provider)}</span>}
          {getPhone(provider) && <span>Phone: {getPhone(provider)}</span>}
        </div>

        {confirmation ? (
          <div className="appointment-modal__success">
            <div className="appointment-modal__success-icon">✓</div>
            <h3>Booking accepted by the backend</h3>
            <p>Your appointment request was successfully submitted.</p>

            <div className="appointment-modal__confirmation-details">
              <p>
                <strong>Provider:</strong> {doctorName}
              </p>
              <p>
                <strong>Facility:</strong>{' '}
                {doctor?.hospital || doctor?.hospital_name || providerName}
              </p>
              <p>
                <strong>Appointment:</strong> {formatSlot(slot)}
              </p>
              {confirmation?.delivery?.patient && (
                <p>
                  <strong>Patient notification:</strong>{' '}
                  {confirmation.delivery.patient}
                </p>
              )}
            </div>

            <button
              type="button"
              className="provider-discovery__book-button"
              onClick={onClose}
            >
              Done
            </button>
          </div>
        ) : doctorsLoading ? (
          <div className="provider-discovery__loading" aria-live="polite">
            <span className="provider-discovery__spinner" />
            <span>Checking available doctors and appointment slots...</span>
          </div>
        ) : matchingDoctors.length === 0 ? (
          <DemoBooking provider={providerName} phone={getPhone(provider)}
            report={saved} onClose={onClose} />
        ) : (
          <form className="appointment-modal__form" onSubmit={submitAppointment}>
            {matchingDoctors.length > 1 && (
              <div className="appointment-modal__field appointment-modal__wide">
                <label htmlFor="appointment-doctor">
                  Select a registered doctor (may not be from {providerName})
                </label>
                <select
                  id="appointment-doctor"
                  value={doctor ? String(getBackendDoctorId(doctor)) : ''}
                  onChange={(event) => {
                    const selectedDoctor = matchingDoctors.find(
                      (item) =>
                        String(getBackendDoctorId(item)) === event.target.value
                    );
                    if (selectedDoctor) {
                      loadDoctorSlots(selectedDoctor);
                    }
                  }}
                  disabled={busy || slotsLoading}
                  required
                >
                  <option value="">Choose a doctor</option>
                  {matchingDoctors.map((item, index) => (
                    <option
                      key={`${getBackendDoctorId(item)}-${index}`}
                      value={String(getBackendDoctorId(item))}
                    >
                      {getDoctorName(item)}
                      {item.specialty ? ` — ${item.specialty}` : ''}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {doctor && (
              <div className="appointment-modal__selected-doctor">
                <strong>{doctorName}</strong>
                {doctor.specialty && <span>{doctor.specialty}</span>}
                {doctor.hospital && <span>{doctor.hospital}</span>}
              </div>
            )}

            <div className="appointment-modal__field appointment-modal__wide">
              <label htmlFor="appointment-slot">Available date and time</label>
              {slotsLoading ? (
                <p className="appointment-modal__muted">
                  Loading available appointment times...
                </p>
              ) : slots.length === 0 ? (
                <p className="appointment-modal__muted">
                  No available slots were returned by the booking API.
                </p>
              ) : (
                <select
                  id="appointment-slot"
                  value={slot}
                  onChange={(event) => setSlot(event.target.value)}
                  disabled={busy}
                  required
                >
                  {slots.map((item, index) => (
                    <option value={item} key={`${item}-${index}`}>
                      {formatSlot(item)}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="appointment-modal__form-grid">
              <div className="appointment-modal__field">
                <label htmlFor="appointment-name">Full name</label>
                <input
                  id="appointment-name"
                  value={form.name}
                  onChange={(event) => updateForm('name', event.target.value)}
                  maxLength={100}
                  required
                />
              </div>

              <div className="appointment-modal__field">
                <label htmlFor="appointment-age">Age</label>
                <input
                  id="appointment-age"
                  type="number"
                  min="0"
                  max="120"
                  value={form.age}
                  onChange={(event) => updateForm('age', event.target.value)}
                  required
                />
              </div>

              <div className="appointment-modal__field">
                <label htmlFor="appointment-sex">Sex</label>
                <select
                  id="appointment-sex"
                  value={form.sex}
                  onChange={(event) => updateForm('sex', event.target.value)}
                >
                  <option value="unspecified">Prefer not to say</option>
                  <option value="female">Female</option>
                  <option value="male">Male</option>
                  <option value="other">Other</option>
                </select>
              </div>

              <div className="appointment-modal__field">
                <label htmlFor="appointment-email">Email</label>
                <input
                  id="appointment-email"
                  type="email"
                  value={form.email}
                  onChange={(event) => updateForm('email', event.target.value)}
                  maxLength={200}
                  required
                />
              </div>

              <div className="appointment-modal__field appointment-modal__wide">
                <label htmlFor="appointment-phone">Phone number (optional)</label>
                <input
                  id="appointment-phone"
                  type="tel"
                  value={form.phone}
                  onChange={(event) => updateForm('phone', event.target.value)}
                  maxLength={30}
                />
              </div>

              <div className="appointment-modal__field appointment-modal__wide">
                <label htmlFor="appointment-symptoms">
                  Reason for appointment / notes (optional)
                </label>
                <textarea
                  id="appointment-symptoms"
                  rows={3}
                  value={form.symptoms}
                  onChange={(event) =>
                    updateForm('symptoms', event.target.value)
                  }
                  maxLength={1000}
                />
              </div>
            </div>

            <div className="appointment-modal__field">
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
                  if (!/\.txt$/i.test(file.name) || file.size > 200000) {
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
            </div>
            {saved ? (
              <label className="appointment-modal__consent">
                <input type="checkbox" checked={attach} disabled={busy}
                  onChange={(e) => setAttach(e.target.checked)} />
                <span>
                  Share my AI report ({saved.finding}, {saved.createdAt}) with {doctorName || 'the doctor'}.
                </span>
              </label>
            ) : (
              <p className="appointment-modal__muted">
                No final report yet. Generate and approve one to attach it.
              </p>
            )}
            <label className="appointment-modal__consent">
              <input
                type="checkbox"
                checked={consent}
                onChange={(event) => setConsent(event.target.checked)}
                disabled={busy}
              />
              <span>
                I agree to submit my name, contact details and appointment notes
                to the selected registered doctor for this booking.
              </span>
            </label>

            {error && (
              <p className="appointment-modal__error" role="alert">
                {error}
              </p>
            )}

            <div className="appointment-modal__actions">
              <button
                type="button"
                className="appointment-modal__secondary"
                onClick={onClose}
                disabled={busy}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="provider-discovery__book-button"
                disabled={busy || slotsLoading || !doctor || !slot || !consent}
              >
                {busy ? 'Submitting appointment...' : 'Confirm Appointment'}
              </button>
            </div>
          </form>
        )}
      </section>
    </div>
  );
}

function unwrapDoctorList(response) {
  if (Array.isArray(response)) return response;
  const candidates = [
    response?.doctors,
    response?.items,
    response?.results,
    response?.data,
  ];
  return candidates.find(Array.isArray) || [];
}

function findBookableDoctors(provider, type, registeredDoctors) {
  const name = getProviderName(provider);
  return registeredDoctors.filter(
    (doctor) =>
      getBackendDoctorId(doctor) != null &&
      namesMatch(
        type === 'doctor' ? getDoctorName(doctor) : getDoctorHospital(doctor),
        name
      )
  );
}

function namesMatch(first, second) {
  const a = normalizeName(first);
  const b = normalizeName(second);
  if (!a || !b) return false;
  return (
    a === b || (a.length > 6 && b.length > 6 && (a.includes(b) || b.includes(a)))
  );
}

function normalizeName(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function getBackendDoctorId(doctor) {
  return doctor?.id ?? doctor?.doctor_id ?? null;
}

function getDoctorName(doctor) {
  return (
    doctor?.name ||
    doctor?.doctor_name ||
    doctor?.full_name ||
    'Registered doctor'
  );
}

function getDoctorHospital(doctor) {
  return (
    doctor?.hospital ||
    doctor?.hospital_name ||
    doctor?.clinic ||
    doctor?.clinic_name ||
    doctor?.facility_name ||
    ''
  );
}

function normalizeSlot(value) {
  if (typeof value === 'string') return value;
  if (value && typeof value === 'object') {
    return value.slot_start || value.start || value.datetime || value.value || '';
  }
  return '';
}

function formatSlot(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleString(undefined, {
    weekday: 'long',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}
