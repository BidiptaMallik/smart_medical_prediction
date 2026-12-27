import { useEffect, useRef, useState } from 'react';
import './ChatWidget.css';
import { streamChat } from '../api';
import FormattedAIContent from './FormattedAIContent';

const WITH_SCAN = ['What does my top finding mean?', 'How reliable are these results?', 'How does booking work?'];
const NO_SCAN = ['How does this app work?', 'What kind of image can I upload?'];

export default function ChatWidget({ predictions }) {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [size, setSize] = useState({ width: 350, height: 400 });
  const abortRef = useRef(null);
  const endRef = useRef(null);
  const previousPredictions = useRef(predictions);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' });
  }, [messages, open]);

  useEffect(() => () => abortRef.current?.abort(), []);

  useEffect(() => {
    if (previousPredictions.current !== predictions) {
      abortRef.current?.abort();
      setMessages([]);
      setError('');
    }
    previousPredictions.current = predictions;
  }, [predictions]);

  const send = async (text) => {
    const content = text.trim();
    if (!content || busy) return;

    const history = [...messages, { role: 'user', content }];
    setMessages([...history, { role: 'assistant', content: '' }]);
    setInput('');
    setError('');
    setBusy(true);
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      await streamChat({
        messages: history.slice(-8),
        predictions: predictions || [],
        signal: controller.signal,
        onToken: (token) => setMessages((current) => {
          const updated = current.slice();
          const last = updated[updated.length - 1];
          updated[updated.length - 1] = { ...last, content: last.content + token };
          return updated;
        }),
      });
    } catch (requestError) {
      if (requestError.name !== 'AbortError') setError(requestError.message);
    } finally {
      setMessages((current) => (
        current.length && current[current.length - 1].role === 'assistant' && !current[current.length - 1].content
          ? current.slice(0, -1)
          : current
      ));
      setBusy(false);
      abortRef.current = null;
    }
  };

  const clear = () => {
    abortRef.current?.abort();
    setMessages([]);
    setError('');
  };

  const startResize = (event) => {
    event.preventDefault();
    const startX = event.clientX;
    const startY = event.clientY;
    const startWidth = size.width;
    const startHeight = size.height;

    const onMove = (moveEvent) => {
      const maxWidth = Math.max(320, window.innerWidth - 40);
      const maxHeight = Math.max(340, window.innerHeight - 48);
      const nextWidth = Math.min(maxWidth, Math.max(280, startWidth + (startX - moveEvent.clientX)));
      const nextHeight = Math.min(maxHeight, Math.max(300, startHeight + (startY - moveEvent.clientY)));
      setSize({ width: nextWidth, height: nextHeight });
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const suggestions = predictions ? WITH_SCAN : NO_SCAN;

  return (
    <>
      {!open && (
        <button className="chat-fab mono" onClick={() => setOpen(true)} aria-label="Open Quicky AI assistant">
          <QuickyBot3D />
          <span className="chat-fab__label">Quicky</span>
        </button>
      )}
      {open && (
        <aside
          className="chat"
          aria-label="Quicky AI assistant"
          style={{ width: `${size.width}px`, height: `${size.height}px` }}
        >
          <div
            className="chat__resize"
            onPointerDown={startResize}
            role="separator"
            aria-label="Drag to resize assistant"
            title="Drag to resize"
          />
          <header className="chat__head">
            <span className="chat__title mono">
              <QuickyBot3D small />
              <span>QUICKY · AI</span>
            </span>
            <div className="chat__tools">
              {messages.length > 0 && <button className="chat__tool mono" onClick={clear}>Clear</button>}
              <button className="chat__tool mono" onClick={() => setOpen(false)} aria-label="Close assistant">Close</button>
            </div>
          </header>

          <div className="chat__log" role="log" aria-live="polite" aria-relevant="additions text">
            {messages.length === 0 && (
              <div className="chat__empty">
                <p>
                  {predictions
                    ? "Hi, I'm Quicky! Ask me about these scan estimates or the appointment process."
                    : "Hi, I'm Quicky! Ask me about the app, or upload a scan to discuss its estimates."}
                </p>
                {suggestions.map((suggestion) => (
                  <button key={suggestion} className="chat__chip" onClick={() => send(suggestion)}>{suggestion}</button>
                ))}
              </div>
            )}
            {messages.map((message, index) => (
              <div key={`${index}-${message.role}`} className={`chat__msg chat__msg--${message.role}`}>
                {message.content ? (
                  message.role === 'assistant' ? (
                    <FormattedAIContent value={message.content} variant="compact" />
                  ) : (
                    message.content
                  )
                ) : (
                  busy && index === messages.length - 1 ? (
                    <span className="chat__typing" aria-label="Assistant is responding">
                      <i /><i /><i />
                    </span>
                  ) : null
                )}
              </div>
            ))}
            {error && <p className="chat__error">{error}</p>}
            <div ref={endRef} />
          </div>

          <form className="chat__form" onSubmit={(event) => { event.preventDefault(); send(input); }}>
            <input
              value={input}
              onChange={(event) => setInput(event.target.value)}
              placeholder="Ask Quicky a question..."
              maxLength={2000}
              disabled={busy}
              aria-label="Message Quicky"
            />
            {busy
              ? <button type="button" className="chat__send" onClick={() => abortRef.current?.abort()}>Stop</button>
              : <button type="submit" className="chat__send" disabled={!input.trim()}>Send</button>}
          </form>
        </aside>
      )}
    </>
  );
}

function QuickyBot3D({ small = false }) {
  const w = small ? 28 : 48;
  const h = small ? 34 : 60;
  const uid = small ? 'sm' : 'lg';

  return (
    <svg
      className={`quicky-3d ${small ? 'quicky-3d--small' : ''}`}
      viewBox="0 0 80 100"
      width={w}
      height={h}
      aria-hidden="true"
    >
      <defs>
        <radialGradient id={`q-head-${uid}`} cx="35%" cy="28%" r="70%">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="45%" stopColor="#cbd5e1" />
          <stop offset="100%" stopColor="#475569" />
        </radialGradient>
        <linearGradient id={`q-body-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#f8fafc" />
          <stop offset="50%" stopColor="#94a3b8" />
          <stop offset="100%" stopColor="#334155" />
        </linearGradient>
        <linearGradient id={`q-visor-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#0f172a" />
          <stop offset="100%" stopColor="#020617" />
        </linearGradient>
        <radialGradient id={`q-glow-${uid}`} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#5eead4" />
          <stop offset="100%" stopColor="#0ea5e9" />
        </radialGradient>
        <radialGradient id={`q-shadow-${uid}`} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="rgba(94, 234, 212, 0.55)" />
          <stop offset="100%" stopColor="rgba(94, 234, 212, 0)" />
        </radialGradient>
      </defs>

      {/* Standing Floor Shadow */}
      <ellipse cx="40" cy="94" rx="22" ry="4.5" fill={`url(#q-shadow-${uid})`} />

      <g className="quicky-3d__rig">
        {/* Legs & Boots */}
        <rect x="28" y="72" width="8" height="14" rx="4" fill={`url(#q-body-${uid})`} />
        <rect x="44" y="72" width="8" height="14" rx="4" fill={`url(#q-body-${uid})`} />
        <ellipse cx="32" cy="87" rx="6.5" ry="3.8" fill="#1e293b" stroke="#5eead4" strokeWidth="1" />
        <ellipse cx="48" cy="87" rx="6.5" ry="3.8" fill="#1e293b" stroke="#5eead4" strokeWidth="1" />

        {/* Right Arm (resting) */}
        <rect x="57" y="47" width="8" height="20" rx="4" fill={`url(#q-body-${uid})`} />
        <circle cx="61" cy="68" r="4" fill={`url(#q-glow-${uid})`} />

        {/* Left Arm (waving) */}
        <g className="quicky-3d__arm-wave">
          <rect x="13" y="40" width="8" height="20" rx="4" transform="rotate(-24 17 50)" fill={`url(#q-body-${uid})`} />
          <circle cx="13" cy="39" r="4" fill={`url(#q-glow-${uid})`} />
        </g>

        {/* 3D Torso */}
        <rect x="23" y="44" width="34" height="30" rx="11" fill={`url(#q-body-${uid})`} stroke="rgba(255,255,255,0.45)" strokeWidth="0.9" />
        <rect x="29" y="51" width="22" height="15" rx="6" fill="#0f172a" stroke="rgba(94, 234, 212, 0.45)" strokeWidth="1" />
        <circle className="quicky-3d__core" cx="40" cy="58.5" r="4.2" fill={`url(#q-glow-${uid})`} />

        {/* Neck */}
        <rect x="35" y="38" width="10" height="7" rx="2" fill="#334155" />

        {/* Antenna */}
        <line x1="40" y1="13" x2="40" y2="5" stroke="#94a3b8" strokeWidth="2.2" strokeLinecap="round" />
        <circle className="quicky-3d__antenna" cx="40" cy="4.5" r="3.4" fill={`url(#q-glow-${uid})`} />

        {/* 3D Head */}
        <rect x="19" y="13" width="42" height="27" rx="13" fill={`url(#q-head-${uid})`} stroke="rgba(255,255,255,0.6)" strokeWidth="1" />
        {/* Head Specular Highlight */}
        <ellipse cx="32" cy="18" rx="10" ry="2.6" fill="rgba(255,255,255,0.55)" />

        {/* Glossy 3D Visor */}
        <rect x="24" y="19" width="32" height="15" rx="7" fill={`url(#q-visor-${uid})`} stroke="rgba(56, 189, 248, 0.4)" strokeWidth="0.9" />

        {/* Glowing Eyes & Smile */}
        <ellipse className="quicky-3d__eye" cx="33" cy="25.5" rx="2.6" ry="3.1" fill="#5eead4" />
        <ellipse className="quicky-3d__eye" cx="47" cy="25.5" rx="2.6" ry="3.1" fill="#5eead4" />
        <path d="M35.5 30 Q40 33 44.5 30" fill="none" stroke="#38bdf8" strokeWidth="1.6" strokeLinecap="round" />
      </g>
    </svg>
  );
}
