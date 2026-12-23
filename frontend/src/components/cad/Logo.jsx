// The CADRUN logo: a cube seen from its corner that reads as a C, with a run sign in it. The letters are drawn, not set in a font.
export const LogoMark = ({ size = 18, className = "" }) => (
  <svg viewBox="0 0 64 64" width={size} height={size} className={className} aria-hidden="true">
    <path d="M59 17L32 1.5L5 17V47L32 62.5L59 47L47.5 40.4L32 49.3L16.5 40.4V23.6L32 14.7L47.5 23.6Z" fill="#22C7E6"/>
    <path d="M26 20.5V43.5L46 32Z" fill="#fff"/>
  </svg>
);

export const LogoWord = ({ height = 11, className = "" }) => (
  <svg viewBox="0 0 569 100" height={height} width={height * 5.69} className={className} role="img" aria-label="CADRUN">
    <g><g transform="translate(0 0)"><path d="M76 8.5H30.5L8.5 30.5V69.5L30.5 91.5H76" fill="none" stroke="currentColor" strokeWidth="17"/></g><g transform="translate(98 0)"><path d="M8.5 100V30.5L30.5 8.5H45.5L67.5 30.5V100M8.5 62H67.5" fill="none" stroke="currentColor" strokeWidth="17"/></g><g transform="translate(196 0)"><path d="M8.5 8.5H45.5L67.5 30.5V69.5L45.5 91.5H8.5Z" fill="none" stroke="currentColor" strokeWidth="17"/></g><g transform="translate(294 0)"><path d="M8.5 100V8.5H49.9L67.5 26.1V38.4L49.9 56H8.5" fill="none" stroke="currentColor" strokeWidth="17"/><path d="M27.4 56H48.6L79 100H57.8Z" fill="currentColor"/></g><g transform="translate(392 0)"><path d="M8.5 0V80.5L19.5 91.5H56.5L67.5 80.5V0" fill="none" stroke="currentColor" strokeWidth="17"/></g><g transform="translate(490 0)"><path d="M0 100V0H20.4L59 67.7V0H76V100H55.6L17 32.3V100Z" fill="currentColor"/></g></g>
  </svg>
);

export const Logo = ({ size = 18 }) => (
  <span className="inline-flex shrink-0 items-center" style={{ gap: size * 0.34 }}><LogoMark size={size} /><LogoWord height={size * 0.6} /></span>
);
