import './day-track.css';

// Place inside the dark .kp-day surface, in place of the day Bar.
// The active line and sail both use the same clamped count.
export function DayTrack({ done, eligible }: { done: number; eligible: number }) {
  if (eligible <= 0) return null;
  const value = Math.min(eligible, Math.max(0, done));
  const progress = `${(value / eligible) * 100}%`;
  return (
    <div
      className="kp-track"
      role="progressbar"
      aria-label="Habits done"
      aria-valuemin={0}
      aria-valuemax={eligible}
      aria-valuenow={value}
      aria-valuetext={`${value} of ${eligible} done`}
    >
      <svg className="kp-hills" viewBox="0 0 360 56" preserveAspectRatio="none" aria-hidden="true">
        <path fill="#255365" d="M0 25Q28 14 61 31T128 40T218 28T288 28T360 16V56H0Z" />
        <path fill="#206875" d="M0 33Q41 20 87 39T189 44T287 36T360 28V56H0Z" />
        <path fill="#14807E" d="M0 47Q44 37 80 45T152 50T226 42T294 44T360 35V56H0Z" />
      </svg>
      <svg className="kp-sky" viewBox="0 0 106 44" aria-hidden="true">
        <circle cx="77" cy="21" r="18" fill="#FFCC70" />
        <path fill="#255365" d="M45 36Q66 23 80 29T106 17V44H45Z" />
        <path fill="#206875" d="M0 44Q33 28 64 36T106 30V44Z" />
        <path
          d="M4 12Q8 10 12 15Q14 10 20 10M26 5Q29 4 31 7Q33 4 36 4"
          stroke="#BCEAE3"
          strokeWidth="1.6"
          strokeLinecap="round"
          fill="none"
        />
      </svg>
      <div className="kp-water" aria-hidden="true">
        <div className="kp-line">
          <span className="kp-distance" style={{ width: progress }} />
          <svg className="kp-boat" viewBox="0 0 34 35" style={{ left: progress }}>
            <path d="M17 3V27" stroke="#10394B" strokeWidth="3" />
            <path fill="#FBFEFB" stroke="#10394B" d="M15.8 2L2.8 23.7H15.8Z" />
            <path fill="#FFC466" stroke="#10394B" d="M18.5 6L30 23.7H18.5Z" />
            <path fill="#FF9576" stroke="#10394B" strokeWidth="1.7" d="M1.5 26H32L26 33H8Z" />
          </svg>
        </div>
      </div>
    </div>
  );
}
