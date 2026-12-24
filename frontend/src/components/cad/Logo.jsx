// The CADRUN logo: drawing compasses that run; the arm is the arc they draw. The letters are drawn, not set in a font.
export const LogoMark = ({ size = 18, className = "" }) => (
  <svg viewBox="0 0 64 64" width={size} height={size} className={className} aria-hidden="true">
    <path d="M31 15L41 18L20 49L6 61L10 46Z" fill="#F4F6F8"/>
    <path d="M32 18L41 16L54 37L49 62L43 39L30 23Z" fill="#F4F6F8"/>
    <path d="M10 28Q28 46 59 25" fill="none" stroke="#B6E33A" strokeWidth="6"/>
    <circle cx="39" cy="9" r="8" fill="#B6E33A"/>
  </svg>
);

export const LogoWord = ({ height = 11, className = "" }) => (
  <svg viewBox="0 0 586.633 100" height={height} width={height * 5.86633} className={className} role="img" aria-label="CADRUN">
    <g transform="translate(17.6 0) skewX(-10)"><g transform="translate(0 0)"><path d="M76 9H35Q9 9 9 35V65Q9 91 35 91H76" fill="none" stroke="currentColor" strokeWidth="18"/></g><g transform="translate(98 0)"><path d="M9 100V35Q9 9 35 9H41Q67 9 67 35V100M9 62H67" fill="none" stroke="currentColor" strokeWidth="18"/></g><g transform="translate(196 0)"><path d="M9 9H41Q67 9 67 35V65Q67 91 41 91H9Z" fill="none" stroke="currentColor" strokeWidth="18"/></g><g transform="translate(294 0)"><path d="M9 100V9H46.2Q67 9 67 29.8V35.2Q67 56 46.2 56H9" fill="none" stroke="currentColor" strokeWidth="18"/><path d="M27.4 56H49.9L79 100H56.5Z" fill="currentColor"/></g><g transform="translate(392 0)"><path d="M9 0V65Q9 91 35 91H41Q67 91 67 65V0" fill="none" stroke="currentColor" strokeWidth="18"/></g><g transform="translate(490 0)"><path d="M0 100V0H21.6L58 65.8V0H76V100H54.4L18 34.2V100Z" fill="currentColor"/></g></g>
  </svg>
);

export const Logo = ({ size = 18 }) => (
  <span className="inline-flex shrink-0 items-center" style={{ gap: size * 0.34 }}><LogoMark size={size} /><LogoWord height={size * 0.6} /></span>
);
