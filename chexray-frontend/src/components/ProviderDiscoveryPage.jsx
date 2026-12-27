import { useState } from 'react';
import { generateAgenticReport } from '../api';
import {
    extractDiscoveryRecords,
    getProviderName,
    getSpecialty,
    getAddress,
    getPhone,
    getWebsite,
} from '../utils/providerParser';
import AppointmentModal from './AppointmentModal';
import PageBackdrop from './PageBackdrop';
import './ProviderDiscoveryPage.css';

const realAddress = (p) => {
    const a = getAddress(p);
    return a.startsWith('Coordinates:') ? '' : a;
};

const phonesOf = (p) =>
    getPhone(p).split(/[;,]/).map((n) => n.trim()).filter(Boolean);

const mapUrl = (p) => {
    const query =
        p.latitude != null && p.longitude != null
            ? `${p.latitude},${p.longitude}`
            : `${getProviderName(p)} ${realAddress(p)}`;
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
};

export default function ProviderDiscoveryPage({ type }) {
    const [location, setLocation] = useState('Kolkata');
    const [records, setRecords] = useState([]);
    const [selected, setSelected] = useState(null);
    const [bookingProvider, setBookingProvider] = useState(null);
    const [status, setStatus] = useState('idle');
    const [error, setError] = useState('');

    const isHospital = type === 'hospital';
    const label = isHospital ? 'hospitals' : 'doctors and clinics';

    async function search() {
        setStatus('loading');
        setError('');
        setRecords([]);
        try {
            const response = await generateAgenticReport({
                user_query: `Find ${label} near ${location}`,
                patient_location: location,
            });
            setRecords(extractDiscoveryRecords(response, type));
            setStatus('done');
        } catch (err) {
            setError(err.message);
            setStatus('error');
        }
    }

    return (
        <div className={`pd ${isHospital ? 'pd--hospital' : 'pd--doctor'}`}>
            <PageBackdrop variant={isHospital ? 'hospital' : 'doctor'} />
            <header className="pd-header">
                <span className="pd-eyebrow mono">AI MEDICAL DISCOVERY</span>
                <h1>Find {label}</h1>
                <p className="pd-subtitle">
                    {isHospital
                        ? 'Discover hospitals and medical centres near your location, view contact details, or book an appointment.'
                        : 'Discover doctors and clinics near your location, view contact details, or book an appointment.'}
                </p>
            </header>

            <div className="pd-search">
                <div className="pd-search__field">
                    <label htmlFor={`pd-location-${type}`} className="mono">
                        YOUR LOCATION
                    </label>
                    <input
                        id={`pd-location-${type}`}
                        aria-label="Your location"
                        value={location}
                        onChange={(e) => setLocation(e.target.value)}
                        placeholder="Enter city or area, e.g. Kolkata"
                    />
                </div>
                <button
                    type="button"
                    className="pd-search__btn"
                    onClick={search}
                    disabled={status === 'loading' || !location.trim()}
                >
                    {status === 'loading' ? 'Searching…' : 'Search'}
                </button>
            </div>

            {status === 'loading' && (
                <div className="pd-loading" aria-live="polite">
                    <span className="pd-spinner" />
                    <span>Searching for {label} near {location}…</span>
                </div>
            )}

            {status === 'error' && (
                <p className="pd-error" role="alert">
                    {error}
                </p>
            )}

            {status === 'done' && (
                <div className="pd-status-bar">
                    <p className="pd-status-text">
                        {records.length
                            ? `Showing ${records.length} ${label} near ${location}. Select a card for details or book an appointment.`
                            : 'No results could be read. Check the console log for the response.'}
                    </p>
                    {records.length > 0 && (
                        <span className="pd-count mono">{records.length} RESULTS</span>
                    )}
                </div>
            )}

            <div className="pd-grid">
                {records.map((p, i) => {
                    const specialty = getSpecialty(p).replace(/[;_]/g, ' ');
                    const address = realAddress(p);
                    const phone = phonesOf(p)[0];

                    return (
                        <article
                            key={i}
                            className="pd-card"
                            style={{ animationDelay: `${Math.min(i * 55, 440)}ms` }}
                            onClick={() => setSelected(p)}
                            onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                    e.preventDefault();
                                    setSelected(p);
                                }
                            }}
                            tabIndex={0}
                            role="button"
                            aria-label={`View details for ${getProviderName(p)}`}
                        >
                            <div className="pd-card__head">
                                <span className="pd-card__icon" aria-hidden="true">
                                    {isHospital ? '✚' : '＋'}
                                </span>
                                {specialty && (
                                    <span className="pd-card__badge mono">{specialty}</span>
                                )}
                            </div>

                            <strong className="pd-card__name">{getProviderName(p)}</strong>

                            <div className="pd-card__meta">
                                <div className="pd-card__row">
                                    <span className="pd-card__label mono">ADDRESS</span>
                                    <span className="pd-card__val">
                                        {address || 'Address not listed'}
                                    </span>
                                </div>
                                <div className="pd-card__row">
                                    <span className="pd-card__label mono">PHONE</span>
                                    <span className="pd-card__val">
                                        {phone || 'Phone not listed'}
                                    </span>
                                </div>
                            </div>

                            <div className="pd-card__footer">
                                <button
                                    type="button"
                                    className="pd-card__book-btn"
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        setBookingProvider(p);
                                    }}
                                >
                                    Book Appointment →
                                </button>
                                <span className="pd-card__details-hint mono">Details</span>
                            </div>
                        </article>
                    );
                })}
            </div>

            {selected && (
                <dialog
                    ref={(el) => el && !el.open && el.showModal()}
                    onClose={() => setSelected(null)}
                >
                    <div className="pd-dialog__head">
                        <span className="pd-eyebrow mono">
                            {isHospital ? 'HOSPITAL DETAILS' : 'SPECIALIST DETAILS'}
                        </span>
                        <h2>{getProviderName(selected)}</h2>
                    </div>

                    {getSpecialty(selected) && (
                        <p className="pd-dialog__spec mono">
                            {getSpecialty(selected).replace(/[;_]/g, ' ')}
                        </p>
                    )}

                    <p className="pd-dialog__addr">
                        {realAddress(selected) || 'Address not listed'}
                    </p>

                    <p className="pd-dialog__note">
                        {phonesOf(selected).length
                            ? 'Book an appointment online or call directly using the number below.'
                            : 'Book an appointment online, or check the website or map.'}
                    </p>

                    <div className="pd-actions">
                        <button
                            type="button"
                            className="pd-btn-primary"
                            onClick={() => {
                                const target = selected;
                                setSelected(null);
                                setBookingProvider(target);
                            }}
                        >
                            Book Appointment →
                        </button>

                        {phonesOf(selected).map((n) => (
                            <a
                                key={n}
                                className="pd-btn"
                                href={`tel:${n.replace(/[^+\d]/g, '')}`}
                            >
                                Call {n}
                            </a>
                        ))}

                        {getWebsite(selected) && (
                            <a
                                className="pd-btn"
                                href={getWebsite(selected)}
                                target="_blank"
                                rel="noreferrer"
                            >
                                Visit website
                            </a>
                        )}

                        <a
                            className="pd-btn"
                            href={mapUrl(selected)}
                            target="_blank"
                            rel="noreferrer"
                        >
                            Open in Maps
                        </a>

                        <button
                            type="button"
                            className="pd-btn-ghost"
                            onClick={() => setSelected(null)}
                        >
                            Close
                        </button>
                    </div>
                </dialog>
            )}

            {bookingProvider && (
                <AppointmentModal
                    provider={bookingProvider}
                    type={type}
                    onClose={() => setBookingProvider(null)}
                />
            )}
        </div>
    );
}
