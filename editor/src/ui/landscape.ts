/** A small woodcut for the library. The same shoreline, by day and by night. */
export function landscape() {
  const art = document.createElement("div");
  art.className = "pc-landscape";
  art.setAttribute("aria-hidden", "true");
  // Irregular stands of firs along the shoreline. All geometry is local and constant.
  const trees = (positions: number[][]) => positions.map(([x, y, size]) =>
    `<use href="#fir" transform="translate(${x} ${y}) scale(${size})"/>`).join("");
  art.innerHTML = `<svg viewBox="0 0 420 154" width="100%" height="100%" preserveAspectRatio="xMidYMax slice" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="sky" x2="0" y2="1">
        <stop stop-color="var(--paper)"/><stop offset=".52" stop-color="var(--sky)"/><stop offset="1" stop-color="var(--horizon)"/>
      </linearGradient>
      <linearGradient id="lake" x2="0" y2="1">
        <stop stop-color="var(--lake)"/><stop offset="1" stop-color="var(--foam)"/>
      </linearGradient>
      <path id="fir" d="M0 -44 -1.2 -36 -3 -33 -2 -33 -4 -29 -2 -30 -5 -24 -3 -25 -6 -20 -4 -20 -7 -15 -4 -16 -8 -10 -5 -11 -9 -5 -6 -6 -10 -1 -1 -3 -1 1H1V-3L9 -1 6 -5 9 -4 5 -10 7 -10 4 -15 7 -14 4 -20 6 -19 3 -25 5 -24 2 -30 4 -29 1 -35 2 -34Z"/>
      <pattern id="etch" width="5" height="6" patternUnits="userSpaceOnUse"><path d="m0 6 5-6" stroke="currentColor" stroke-width=".55" opacity=".16"/></pattern>
    </defs>
    <path fill="url(#sky)" d="M0 0h420v154H0z"/>
    <circle cx="276" cy="73" r="23" fill="var(--sun)"/>
    <g class="pc-moon"><circle cx="285" cy="65" r="20" fill="var(--sky)"/>
      <path stroke="var(--sun)" d="M174 46h5m-2.5-2.5v5m43-26h3m-1.5-1.5v3M320 59h4m-2-2v4M114 68h3m-1.5-1.5v3"/></g>
    <g fill="var(--haze)">
      <path d="M74 77q16-2 24-5t20 0q7-6 25-3l10 4 31 2zM219 66l23-2 9-2 15 4zM282 77l25-3 9-4 14 3 31 3z"/>
    </g>
    <path fill="var(--far)" d="M0 105 49 78l19 8 16 2 39 13 24-10 15-1 23-9 19 5 18-3 23 5 26 3 34-8 31-11 31 3 53-11v62H0Z"/>
    <path fill="var(--ridge)" d="m0 64 27 8 21 10 36 8 24 10 36 2 33 7 30 3 21 3H0Zm216 49 20-5 38-6 42-15 23-2 29-13 34-6 18-8v65Z"/>
    <path fill="url(#etch)" d="m0 64 27 8 21 10 36 8 24 10 36 2 33 7 30 3 21 3H0Z"/>
    <path fill="url(#lake)" d="M0 113h420v41H0z"/>
    <path fill="var(--glint)" d="M86 115h242l-66 2 27 1-7 1 33 1-77 2 21-2-56-1 62-3ZM258 126l32-2-12 2 28 1-57 1ZM135 122h64l-48 1ZM113 130h55l-32 2ZM311 119h26l-10 1ZM183 137h112l-70 2Z"/>
    <path fill="var(--forest)" d="M0 89 32 93 56 105 94 110 105 115 168 119 0 125zm420-12-52 13-16 11-33 7-26 6 127 2z"/>
    <g fill="var(--forest)">
      ${trees([[39,102,.48],[51,105,.34],[62,108,.32],[66,109,.48],[70,110,.36],[76,110,.28],[84,111,.23],[90,112,.18],[94,113,.22],[101,115,.14],[110,116,.18],[118,117,.12],[317,110,.17],[322,109,.2],[326,108,.17],[333,107,.31],[338,106,.34],[343,105,.26],[348,103,.42],[355,104,.49],[360,102,.36],[366,99,.62],[374,99,.52],[382,98,.82],[389,97,.5],[402,92,.7]])}
    </g>
    <g fill="var(--pine)">
      <path d="m0 98 32 10 14 8 30 4 17 6 26 5 21 6 45 5 9 12H0zm420 4-34 6-23 10-29 7-14 6-63 10-19 13h182z"/>
      ${trees([[0,103,1.65],[11,111,1.12],[20,108,1.46],[30,112,.71],[36,118,1.17],[44,118,.62],[51,120,.74],[58,121,.51],[64,122,.67],[70,123,.47],[78,124,.39],[85,127,.53],[90,128,.37],[98,130,.26],[108,133,.35],[117,134,.22],[336,127,.33],[343,125,.45],[348,125,.24],[355,122,.48],[363,121,.38],[373,117,.68],[380,116,.52],[387,116,.87],[398,114,1.24],[408,110,.88],[418,112,1.7]])}
      <path d="m205 121 22-.5-4 4h-14zM215 118.5l.7-24 1.3 24z"/>
    </g>
    <path fill="var(--sail)" d="M214 99v19h-13zm4 5 9 14h-9z"/>
    <path fill="var(--sun)" d="m201 118 13-19-5 19Z"/>
    <path stroke="var(--forest)" opacity=".6" stroke-linecap="round" d="M208 126h17m-14 2h8m-11 2h16"/>
    <path fill="none" stroke="var(--bird)" stroke-width="1.5" stroke-linecap="round" d="M121 84q4-1 7 3 3-5 8-5m4-24q6 0 10 5 4-7 11-8m8 13q4 0 7 3 2-4 7-5"/>
  </svg>`;
  return art;
}
