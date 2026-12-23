/**
 * The languages in which ML Kit 19 reads handwriting, without its sets for emoji, shapes and gestures.
 * They are listed here because the library must not be started just to show them.
 */
export const LANGUAGES: string[] = `
  aa-Latn abs-Latn-ID ace-Latn-ID act-Latn-NL af am an-Latn-ES anw-Latn-NG ar as awa-Deva-IN az-Latn-AZ bah-Latn-BS bar-Latn-AT bcq-Latn-ET be
  ber-Latn bew-Latn-ID bfy-Deva-IN bfz-Deva-IN bg bgc-Deva-IN bgq-Deva-IN bgq-Deva-PK bgx-Latn-TR bgz-Latn-ID bhb-Deva bho-Deva-IN bi-Latn-VU
  bik-Latn-PH bjj-Deva-IN bjn-Latn-ID bn bn-Latn bo-Tibt bom-Latn-NG brx-Deva brx-Latn bs bto-Latn-PH btz-Latn-ID bzc-Latn-MG ca ceb-Latn
  cgg-Latn-UG ch-GU cjk-Latn-CD co-Latn cps-Latn-PH crs-Latn-SC cs cy cyo-Latn-PH da de de-AT de-BE de-CH de-DE de-LU dnj-Latn-CI doi-Deva
  doi-Latn drs-Latn-ET drt-Latn-NL dsb-DE el en en-AU en-CA en-GB en-IN en-KE en-NG en-PH en-US en-ZA eo es es-AR es-ES es-MX es-US et et-EE
  eu eu-ES ext-Latn-ES fa fan-Latn-GQ fi fil-Latn fj-FJ fo-FO fr fr-002 fr-BE fr-CA fr-CH fr-FR fy ga gax-Latn-ET gay-Latn-ID gbm-Deva-IN
  gcr-Latn-GF gd-Latn gd-Latn-GB gdx-Deva-IN gju-Deva gl gl-ES gos-Latn-NL gpe-Latn-GH gsw-CH gu gu-Latn gv gyn-Latn haq-Latn-TZ haw-Latn
  hdy-Latn he hi hi-Latn hif-Deva hil-Latn-PH hmn-Latn hne-Deva-IN hni-Latn-CN ho-Latn-PG hoj-Deva-IN hr hrx-Latn-BR ht hu hy id igb-Latn-NG
  ii-Latn ilo-Latn-PH is it it-CH it-IT ium-Latn-CN ja jam-Latn-JM jax-Latn-ID jbo-Latn jv-Latn ka kde-Latn-TZ kfr-Deva-IN kfy-Deva-IN
  kge-Latn-ID kha-Latn-IN kj-Latn kk kl km kmb-Latn-AO kmz-Latn kn kn-Latn ko kok kok-IN kok-Latn kru-Deva-IN ks-Deva ks-Latn ksh-Latn-DE
  ktb-Latn ktu-Latn-CD ku-Latn kw-Latn-GB ky-Cyrl la lad-Latn-BA laj-Latn-UG lb led-Latn-CD lld-Latn-IT lmn-Deva lo lon-Latn-MW lt luy-Latn-KE
  lv mad-Latn-ID mag-Deva-IN mai-IN mai-Latn mas-Latn-KE max-Latn-ID mdh-Latn-PH mel-Latn-MY meo-Latn-MY mfb-Latn-ID mfp-Latn-ID mg mi-Latn
  min-Latn-ID mk ml ml-Latn mn-Cyrl mni-Latn mqy-Latn-ID mr mr-IN mr-Latn mrw-Latn-PH ms ms-BN ms-MY msi-Latn-MY mt mtr-Deva-IN mui-Latn-ID
  mup-Deva-IN mve-Deva-PK mwr-Deva-IN mww-Latn-CN my myx-Latn-UG nah-Latn nap-Latn-IT ndc-Latn-ZW ne ne-IN ne-Latn ne-NP new-Deva-NP
  ng-Latn-NA nga-Latn-CD niq-Latn-KE nl-BE nl-NL nn-NO no noe-Deva-IN nr-ZA nso ny nym-Latn-TZ nyo-Latn-UG oc-Latn-FR oj-Latn olo-Latn-RU om
  or or-Latn pa pa-Latn pag-Latn-PH pam-Latn-PH pap-Latn pcc-Latn-CN pcd-Latn-BE pcm-Latn-NG pko-Latn-KE pl pms-Latn-IT pmy-Latn-ID
  pov-Latn-GW prk-Latn-MM pse-Latn-ID pt pt-002 pt-BR pt-PT qu-PE quc-Latn rcf-Latn-RE rkt-Deva-IN rm-CH rn-BI ro-RO ru rwr-Deva-IN sa-Deva-IN
  sa-Latn sat-Deva sat-Latn sc-Latn-IT sck-Deva-IN sco-Latn-GB sd-Deva sd-Latn sdc-Latn-IT sg-CF sgc-Latn-KE sgj-Deva-IN sgs-Latn-LT si sk
  skg-Latn-MG sl sm sn-Latn so sq sr-Cyrl sr-Latn-RS ss-SZ stv-Latn su-Latn suk-Latn-TZ sv-FI sv-SE sw swv-Deva-IN sxu-Latn-DE syl-Latn ta
  ta-Latn tdx-Latn-MG te te-Latn tet-Latn-TL tg-Cyrl th ti tk-Latn tn-BW tpi tr-TR trf-Latn-TT trp-Latn ts tsg-Latn-PH tum-Latn-MW tuv-Latn-KE
  twd-Latn-NL uk unr-Deva-IN unr-Latn ur ur-Latn ur-PK uz-Latn vel-Latn-NL vep-Latn-RU vi vkt-Latn-ID wa-Latn-BE wbr-Deva-IN wry-Deva-IN xh
  xmm-Latn-ID xnr-Deva-IN ymm-Latn-SO za-Latn-CN zh-Hani zh-Hani-CN zh-Hani-HK zh-Hani-TW zu zyj-Latn-CN
`.trim().split(/\s+/);

const names = typeof Intl.DisplayNames === "function" ? new Intl.DisplayNames("en", { type: "language", fallback: "none" }) : null;

/** The English name, or the tag itself where this browser knows no name for it. */
export function languageName(tag: string): string {
  const name = names?.of(tag);
  // Without a name for the language, all that comes back is its code with the script and the country.
  return !name || name.startsWith(tag.split("-")[0] + " (") ? tag : name;
}

/** Tag and name of each language to choose from, by name. One that is only a code to read is left out, unless it is `current`. */
export function languageChoices(current: string): [tag: string, name: string][] {
  const all = LANGUAGES.map((tag): [string, string] => [tag, languageName(tag)]);
  return all.filter(([tag, name]) => !names || name !== tag || tag === current).sort((a, b) => a[1].localeCompare(b[1], "en"));
}

/** The language to offer first: the best match for what the phone is set to, in the user's order of preference. */
export function pickLanguage(wanted: readonly string[]): string {
  for (const tag of wanted) {
    let want: Intl.Locale;
    try {
      want = new Intl.Locale(tag).maximize();
    } catch {
      continue;
    }
    // Phones say "nb" for Norwegian, ML Kit "no".
    const language = want.language === "nb" ? "no" : want.language;
    let best = "";
    let most = -Infinity;
    for (const choice of LANGUAGES) {
      const have = new Intl.Locale(choice);
      if (have.language !== language) continue;
      const score = (have.maximize().script === want.script ? 4 : 0) + (have.region ? (have.region === want.region ? 2 : -1) : 0);
      if (score > most) [best, most] = [choice, score];
    }
    if (best) return best;
  }
  return "en-US";
}
