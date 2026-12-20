/** Logo do KineHue: roda de matiz (HSV) com o rastro de um marcador. Arquivo em public/logo.svg. */
export function LogoMark({ size = 28 }: { size?: number }) {
  return <img className="logo-mark" src="/logo.svg" width={size} height={size} alt="" aria-hidden />;
}

/** Nome com "Hue" nas cores do matiz */
export function Wordmark() {
  return <span className="wordmark">Kine<span className="hue-text">Hue</span></span>;
}
