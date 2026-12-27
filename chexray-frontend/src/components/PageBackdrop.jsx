import './PageBackdrop.css';

/**
 * Job-specific animated ambient backdrop for each page.
 * Purely decorative (pointer-events: none, aria-hidden).
 */
export default function PageBackdrop({ variant = 'welcome' }) {
  return (
    <div className={`pbg pbg--${variant}`} aria-hidden="true">
      <div className="pbg__orb pbg__orb--a" />
      <div className="pbg__orb pbg__orb--b" />
      <div className="pbg__orb pbg__orb--c" />

      {variant === 'welcome' && (
        <>
          <div className="pbg__perspective-grid" />
          <div className="pbg__xray-sweep" />
          <div className="pbg__nodes">
            <span className="pbg__node pbg__node--1" />
            <span className="pbg__node pbg__node--2" />
            <span className="pbg__node pbg__node--3" />
            <span className="pbg__node pbg__node--4" />
          </div>
        </>
      )}

      {variant === 'dashboard' && (
        <>
          <div className="pbg__reticle pbg__reticle--1" />
          <div className="pbg__reticle pbg__reticle--2" />
          <div className="pbg__scan-beam" />
          <svg
            className="pbg__ecg"
            viewBox="0 0 1200 160"
            preserveAspectRatio="none"
          >
            <path
              className="pbg__ecg-line"
              d="M0,90 L180,90 L210,90 L225,72 L240,90 L265,90 L278,108 L295,22 L314,138 L328,90 L358,90 L378,76 L398,90 L600,90 L630,90 L645,72 L660,90 L685,90 L698,108 L715,22 L734,138 L748,90 L778,90 L798,76 L818,90 L1200,90"
            />
          </svg>
        </>
      )}

      {variant === 'doctor' && (
        <>
          <svg
            className="pbg__helix"
            viewBox="0 0 1440 320"
            preserveAspectRatio="none"
          >
            <path
              className="pbg__wave pbg__wave--1"
              d="M0,160 C240,60 480,260 720,160 C960,60 1200,260 1440,160"
            />
            <path
              className="pbg__wave pbg__wave--2"
              d="M0,160 C240,260 480,60 720,160 C960,260 1200,60 1440,160"
            />
          </svg>
          <div className="pbg__particles">
            <span /><span /><span /><span /><span /><span />
          </div>
        </>
      )}

      {variant === 'hospital' && (
        <>
          <div className="pbg__radar">
            <span className="pbg__radar-ring pbg__radar-ring--1" />
            <span className="pbg__radar-ring pbg__radar-ring--2" />
            <span className="pbg__radar-ring pbg__radar-ring--3" />
            <span className="pbg__radar-sweep" />
          </div>
          <div className="pbg__crosses">
            <span className="pbg__cross pbg__cross--1">✚</span>
            <span className="pbg__cross pbg__cross--2">✚</span>
            <span className="pbg__cross pbg__cross--3">✚</span>
            <span className="pbg__cross pbg__cross--4">✚</span>
          </div>
        </>
      )}
    </div>
  );
}
