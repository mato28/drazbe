import { z } from 'zod';

export interface RenderedEmail {
  subject: string;
  text: string;
  html: string;
}

export const OTP_TYPES = [
  'email-verification',
  'sign-in',
  'forget-password',
  'change-email',
] as const;

const templates = {
  'auth.otp': z.object({
    otp: z.string().regex(/^\d{4,10}$/),
    type: z.enum(OTP_TYPES),
    expiresInMinutes: z.number().int().positive(),
  }),
  'registration.received': z.object({
    lotTitle: z.string(),
    pseudonym: z.string(),
    registrationDeadline: z.string(),
    depositAmount: z.string(),
    paymentReference: z.string(),
    url: z.string(),
  }),
  'registration.approved': z.object({
    lotTitle: z.string(),
    pseudonym: z.string(),
    startsAt: z.string(),
    url: z.string(),
  }),
  'registration.rejected': z.object({ lotTitle: z.string(), reason: z.string(), url: z.string() }),
  'deposit.confirmed': z.object({
    lotTitle: z.string(),
    depositAmount: z.string(),
    url: z.string(),
  }),
  'bid.receipt': z.object({
    lotTitle: z.string(),
    kind: z.string(),
    amount: z.string(),
    serverTime: z.string(),
    seq: z.string(),
    pseudonym: z.string(),
    hash: z.string(),
    url: z.string(),
  }),
  'auction.won': z.object({
    lotTitle: z.string(),
    price: z.string(),
    contractDeadline: z.string(),
    url: z.string(),
  }),
  'auction.lost': z.object({ lotTitle: z.string(), depositAmount: z.string(), url: z.string() }),
  'auction.closed': z.object({
    lotTitle: z.string(),
    outcome: z.string(),
    reason: z.string(),
    depositAmount: z.string(),
    url: z.string(),
  }),
  'auction.result': z.object({
    lotTitle: z.string(),
    outcome: z.string(),
    price: z.string(),
    url: z.string(),
  }),
  'sale.contract_ready': z.object({
    lotTitle: z.string(),
    contractDeadline: z.string(),
    url: z.string(),
  }),
  'sale.reminder': z.object({
    lotTitle: z.string(),
    task: z.string(),
    deadline: z.string(),
    url: z.string(),
  }),
  'sale.overdue': z.object({
    lotTitle: z.string(),
    task: z.string(),
    deadline: z.string(),
    forTrustee: z.boolean(),
    url: z.string(),
  }),
  /** A milestone after payment (transfer order, land register, handover), for the buyer. */
  'sale.progress': z.object({
    lotTitle: z.string(),
    step: z.string(),
    at: z.string(),
    url: z.string(),
  }),
  'sale.defaulted': z.object({ lotTitle: z.string(), reason: z.string(), url: z.string() }),
  'deposit.refunded': z.object({ lotTitle: z.string(), amount: z.string(), url: z.string() }),
  'bid.outbid': z.object({
    lotTitle: z.string(),
    highest: z.string(),
    yours: z.string(),
    timeLeft: z.string(),
    url: z.string(),
    settingsUrl: z.string(),
  }),
  'auction.ending_soon': z.object({
    lotTitle: z.string(),
    price: z.string(),
    endsAt: z.string(),
    url: z.string(),
    settingsUrl: z.string(),
  }),
  'trustee.account_created': z.object({ name: z.string(), newUser: z.boolean(), url: z.string() }),
  'trustee.access_requested': z.object({
    name: z.string(),
    email: z.string(),
    phone: z.string(),
    licenseNumber: z.string().nullable(),
    firmName: z.string().nullable(),
    message: z.string().nullable(),
    receivedAt: z.string(),
  }),
  'auction.new': z.object({
    lotTitle: z.string(),
    category: z.string(),
    startingPrice: z.string(),
    startsAt: z.string(),
    registrationDeadline: z.string(),
    url: z.string(),
    settingsUrl: z.string(),
  }),
} satisfies Record<string, z.ZodType>;

export type TemplateName = keyof typeof templates;
export type TemplatePayload<T extends TemplateName> = z.infer<(typeof templates)[T]>;

export function isTemplateName(name: string): name is TemplateName {
  return Object.hasOwn(templates, name);
}

const OTP_PURPOSE: Record<(typeof OTP_TYPES)[number], { subject: string; intro: string }> = {
  'email-verification': {
    subject: 'Potrditev e-poštnega naslova',
    intro: 'za potrditev vašega e-poštnega naslova vnesite naslednjo kodo:',
  },
  'sign-in': {
    subject: 'Koda za prijavo',
    intro: 'za prijavo v vaš račun vnesite naslednjo kodo:',
  },
  'forget-password': {
    subject: 'Ponastavitev gesla',
    intro: 'za ponastavitev gesla vnesite naslednjo kodo:',
  },
  'change-email': {
    subject: 'Sprememba e-poštnega naslova',
    intro: 'za potrditev spremembe e-poštnega naslova vnesite naslednjo kodo:',
  },
};

const HTML_ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};
const escapeHtml = (s: string): string => s.replace(/[&<>"']/g, (c) => HTML_ESCAPES[c] ?? c);

const BRAND = 'Slobid';
const C = {
  ink: '#0B1020',
  ink2: '#3B4256',
  subtle: '#6B7385',
  page: '#F6F7F9',
  divider: '#ECEEF2',
  border: '#E4E7EC',
  brand: '#5B67FF',
};
const FONT = "'Host Grotesk',system-ui,-apple-system,'Segoe UI',sans-serif";

/** First letter upper-case: body paragraphs follow "Pozdravljeni," in the text version only. */
const capitalize = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

interface Layout {
  title: string;
  paragraphs: string[];
  /** Key figures in a grey box (label, value), as in the design's emails. */
  facts?: [string, string][];
  /** Large monospaced code (OTP). */
  code?: string;
  link?: { label: string; url: string } | undefined;
  /** Small grey note under the button. */
  note?: string;
  /** "Nastavitve obvestil" link in the footer of optional emails. */
  settingsUrl?: string;
}

/** Email HTML in the Slobid design: grey page, white card, wordmark, title, figures, button. */
function layoutHtml(l: Layout): string {
  const facts = l.facts?.length
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.page};border-radius:12px;margin:20px 0 0;border-collapse:separate">
${l.facts
  .map(
    ([label, value], i) =>
      `<tr><td style="padding:12px 16px;font-size:15px;color:${C.subtle};${i > 0 ? `border-top:1px solid ${C.divider};` : ''}">${escapeHtml(label)}</td><td align="right" style="padding:12px 16px;font-size:15px;font-weight:600;color:${C.ink};${i > 0 ? `border-top:1px solid ${C.divider};` : ''}">${escapeHtml(value)}</td></tr>`,
  )
  .join('\n')}
</table>`
    : '';
  const code = l.code
    ? `<p style="margin:20px 0 0;padding:16px;background:${C.page};border-radius:12px;font-size:30px;font-weight:700;letter-spacing:8px;text-align:center;font-family:ui-monospace,Menlo,monospace;color:${C.ink}">${escapeHtml(l.code)}</p>`
    : '';
  const button = l.link
    ? `<p style="margin:24px 0 0"><a href="${escapeHtml(l.link.url)}" style="display:inline-block;background:${C.brand};color:#FFFFFF;text-decoration:none;font-weight:600;font-size:15px;padding:13px 22px;border-radius:10px">${escapeHtml(l.link.label)}</a></p>`
    : '';
  const note = l.note
    ? `<p style="margin:20px 0 0;font-size:13px;line-height:1.5;color:${C.subtle}">${escapeHtml(l.note)}</p>`
    : '';
  const settings = l.settingsUrl
    ? `<p style="margin:28px 0 0;padding-top:16px;border-top:1px solid ${C.divider};font-size:13px;color:${C.subtle}">Ta obvestila lahko izklopite v <a href="${escapeHtml(l.settingsUrl)}" style="color:${C.subtle}">nastavitvah obvestil</a>.</p>`
    : '';
  return `<!doctype html><html lang="sl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(l.title)}</title></head>
<body style="margin:0;padding:0;background:${C.page}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.page}"><tr><td align="center" style="padding:28px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#FFFFFF;border:1px solid ${C.border};border-radius:16px">
<tr><td style="padding:32px;font-family:${FONT};color:${C.ink}">
<div style="font-size:22px;font-weight:800;letter-spacing:-0.7px;color:${C.ink}">Slo<span style="color:${C.brand}">bid</span><span style="color:${C.ink}">.</span></div>
<h1 style="margin:28px 0 0;font-size:26px;line-height:1.2;font-weight:700;letter-spacing:-0.6px;color:${C.ink}">${escapeHtml(l.title)}</h1>
${l.paragraphs.map((p, i) => `<p style="margin:${i === 0 ? '12px' : '10px'} 0 0;font-size:16px;line-height:1.6;color:${C.ink2}">${escapeHtml(i === 0 ? capitalize(p) : p)}</p>`).join('\n')}
${code}${facts}${button}${note}${settings}
</td></tr></table>
</td></tr></table>
</body></html>`;
}

function renderOtp(p: TemplatePayload<'auth.otp'>): RenderedEmail {
  const purpose = OTP_PURPOSE[p.type];
  const footer =
    'Če te zahteve niste podali vi, to sporočilo prezrite. Kode nikoli ne posredujte drugim osebam.';
  const validity = `Koda velja ${p.expiresInMinutes} min.`;
  return {
    subject: `${purpose.subject} – ${BRAND}`,
    text: `Pozdravljeni,\n\n${purpose.intro}\n\n${p.otp}\n\n${validity}\n\n${footer}\n\n${BRAND}`,
    html: layoutHtml({
      title: purpose.subject,
      paragraphs: [purpose.intro],
      code: p.otp,
      note: `${validity} ${footer}`,
    }),
  };
}

/** Transactional email: greeting + paragraphs in text; title, figures and button in HTML. */
function message(
  subject: string,
  paragraphs: string[],
  link?: { label: string; url: string },
  facts?: [string, string][],
  settingsUrl?: string,
): RenderedEmail {
  const text = [
    'Pozdravljeni,',
    ...paragraphs,
    ...(facts ? [facts.map(([k, v]) => `${k}: ${v}`).join('\n')] : []),
    ...(link ? [`${link.label}: ${link.url}`] : []),
    BRAND,
    ...(settingsUrl ? [`Nastavitve obvestil: ${settingsUrl}`] : []),
  ].join('\n\n');
  const html = layoutHtml({
    title: subject,
    paragraphs,
    link,
    ...(facts ? { facts } : {}),
    ...(settingsUrl ? { settingsUrl } : {}),
  });
  return { subject: `${subject} – ${BRAND}`, text, html };
}

const renderers: Record<TemplateName, (payload: unknown) => RenderedEmail> = {
  'bid.outbid': (payload) => {
    const p = templates['bid.outbid'].parse(payload);
    const m = message(
      'Preglasovani ste',
      [`nekdo je ponudil več za ${p.lotTitle}.`],
      { label: 'Ponudi znova', url: p.url },
      [
        ['Najvišja ponudba', p.highest],
        ['Vaša ponudba', p.yours],
        ['Do konca', p.timeLeft],
      ],
      p.settingsUrl,
    );
    return { ...m, subject: `Preglasovani ste – ${p.lotTitle}` };
  },
  'auction.ending_soon': (payload) => {
    const p = templates['auction.ending_soon'].parse(payload);
    const m = message(
      'Dražba se kmalu konča',
      [`dražba ${p.lotTitle} se konča čez manj kot eno uro.`],
      { label: 'Odpri dražbo', url: p.url },
      [
        ['Trenutna cena', p.price],
        ['Konec', p.endsAt],
      ],
      p.settingsUrl,
    );
    return { ...m, subject: `Dražba se kmalu konča – ${p.lotTitle}` };
  },
  'auction.new': (payload) => {
    const p = templates['auction.new'].parse(payload);
    const m = message(
      'Nova dražba',
      [`v kategoriji »${p.category}« je objavljena nova dražba: ${p.lotTitle}.`],
      { label: 'Odpri dražbo', url: p.url },
      [
        ['Izklicna cena', p.startingPrice],
        ['Začetek', p.startsAt],
        ['Rok za prijavo', p.registrationDeadline],
      ],
      p.settingsUrl,
    );
    return { ...m, subject: `Nova dražba – ${p.lotTitle}` };
  },
  'auth.otp': (payload) => renderOtp(templates['auth.otp'].parse(payload)),
  'registration.received': (payload) => {
    const p = templates['registration.received'].parse(payload);
    return message(
      'Prijava na dražbo je prejeta',
      [
        `prejeli smo vašo prijavo na dražbo »${p.lotTitle}«. Na dražbi boste nastopali pod oznako ${p.pseudonym}.`,
        `Da bo prijava popolna, do ${p.registrationDeadline} naložite podpisano izjavo in plačajte varščino ${p.depositAmount} s sklicem ${p.paymentReference}. Podatki za plačilo in koda UPN QR so na strani prijave.`,
        'Upravitelj bo prijavo potrdil, ko bodo preverjeni vaša identiteta, izjava in plačilo varščine.',
      ],
      { label: 'Odpri prijavo', url: p.url },
      [
        ['Varščina', p.depositAmount],
        ['Sklic', p.paymentReference],
        ['Rok', p.registrationDeadline],
      ],
    );
  },
  'registration.approved': (payload) => {
    const p = templates['registration.approved'].parse(payload);
    return message(
      'Prijava na dražbo je potrjena',
      [
        `upravitelj je potrdil vašo prijavo na dražbo »${p.lotTitle}«.`,
        `Dražba se začne ${p.startsAt}. Dražili boste pod oznako ${p.pseudonym}.`,
      ],
      { label: 'Odpri prijavo', url: p.url },
      [['Začetek', p.startsAt]],
    );
  },
  'registration.rejected': (payload) => {
    const p = templates['registration.rejected'].parse(payload);
    return message(
      'Prijava na dražbo je zavrnjena',
      [`upravitelj je zavrnil vašo prijavo na dražbo »${p.lotTitle}«.`, `Razlog: ${p.reason}`],
      { label: 'Odpri prijavo', url: p.url },
    );
  },
  'deposit.confirmed': (payload) => {
    const p = templates['deposit.confirmed'].parse(payload);
    return message(
      'Plačilo varščine je potrjeno',
      [`upravitelj je potrdil prejem varščine ${p.depositAmount} za dražbo »${p.lotTitle}«.`],
      { label: 'Odpri prijavo', url: p.url },
      [['Varščina', p.depositAmount]],
    );
  },
  'bid.receipt': (payload) => {
    const p = templates['bid.receipt'].parse(payload);
    return message(
      `Potrdilo o oddani ponudbi ${p.amount}`,
      [
        `na dražbi »${p.lotTitle}« je bila zabeležena vaša ponudba (${p.kind}) v znesku ${p.amount}.`,
        `Čas strežnika: ${p.serverTime}. Zaporedna številka: ${p.seq}. Oznaka dražitelja: ${p.pseudonym}.`,
        `Zgoščena vrednost ponudbe (SHA-256): ${p.hash}`,
        'Ponudba je zavezujoča in nepreklicna. Če je niste oddali vi, takoj obvestite upravitelja.',
      ],
      { label: 'Odpri dražbo', url: p.url },
    );
  },
  'auction.won': (payload) => {
    const p = templates['auction.won'].parse(payload);
    return message(
      'Vaša ponudba je bila najvišja',
      [
        `na dražbi »${p.lotTitle}« je bila vaša ponudba ${p.price} najvišja.`,
        `Upravitelj bo pripravil prodajno pogodbo. Podpisati jo morate do ${p.contractDeadline}. Vplačana varščina se všteje v kupnino.`,
        'Če pogodbe ne podpišete ali kupnine ne plačate v roku, varščina zapade v korist stečajne mase.',
      ],
      { label: 'Odpri dražbo', url: p.url },
      [
        ['Ponudba', p.price],
        ['Rok za podpis pogodbe', p.contractDeadline],
      ],
    );
  },
  'auction.lost': (payload) => {
    const p = templates['auction.lost'].parse(payload);
    return message(
      'Dražba je zaključena',
      [
        `dražba »${p.lotTitle}« je zaključena. Vaša ponudba ni bila najvišja.`,
        `Varščino ${p.depositAmount} vam bo upravitelj vrnil na vaš račun. Če številke računa za vračilo še niste vnesli, jo vnesite na strani dražbe.`,
      ],
      { label: 'Odpri dražbo', url: p.url },
    );
  },
  'auction.closed': (payload) => {
    const p = templates['auction.closed'].parse(payload);
    return message(
      'Dražba je zaključena',
      [
        `dražba »${p.lotTitle}« je ${p.outcome}.`,
        ...(p.reason ? [`Razlog: ${p.reason}`] : []),
        `Plačano varščino ${p.depositAmount} vam bo upravitelj vrnil. Če številke računa za vračilo še niste vnesli, jo vnesite na strani dražbe.`,
      ],
      { label: 'Odpri dražbo', url: p.url },
    );
  },
  'auction.result': (payload) => {
    const p = templates['auction.result'].parse(payload);
    return message(
      'Izid dražbe',
      [
        `dražba »${p.lotTitle}« je ${p.outcome}${p.price ? `, najvišja ponudba ${p.price}` : ''}.`,
        'Zapisnik o dražbi bo na voljo v nekaj minutah. Vračila varščin in prodajo urejate na strani dražbe.',
      ],
      { label: 'Odpri dražbo', url: p.url },
    );
  },
  'sale.contract_ready': (payload) => {
    const p = templates['sale.contract_ready'].parse(payload);
    return message(
      'Prodajna pogodba je pripravljena',
      [
        `prodajna pogodba za »${p.lotTitle}« je pripravljena.`,
        `Prenesite jo, podpišite s kvalificiranim elektronskim podpisom (npr. SI-PASS ali lastno kvalificirano potrdilo) in jo naložite nazaj do ${p.contractDeadline}.`,
      ],
      { label: 'Odpri pogodbo', url: p.url },
    );
  },
  'sale.reminder': (payload) => {
    const p = templates['sale.reminder'].parse(payload);
    return message(
      `Opomnik: ${p.task}`,
      [`za nakup »${p.lotTitle}« je rok za naslednji korak (${p.task}) ${p.deadline}.`],
      { label: 'Odpri dražbo', url: p.url },
    );
  },
  'sale.overdue': (payload) => {
    const p = templates['sale.overdue'].parse(payload);
    return message(
      `Rok je potekel: ${p.task}`,
      p.forTrustee
        ? [
            `pri prodaji »${p.lotTitle}« je ${p.deadline} potekel rok (${p.task}), kupec pa obveznosti še ni izpolnil.`,
            'Če kupec obveznosti ne bo izpolnil, lahko na strani dražbe ugotovite neizpolnitev in zadržite varščino.',
          ]
        : [
            `pri nakupu »${p.lotTitle}« je ${p.deadline} potekel rok (${p.task}).`,
            'Obveznost izpolnite čim prej in se obrnite na upravitelja. Ob neizpolnitvi varščina zapade v korist stečajne mase.',
          ],
      { label: 'Odpri dražbo', url: p.url },
    );
  },
  'sale.progress': (payload) => {
    const p = templates['sale.progress'].parse(payload);
    return message(
      `Nakup »${p.lotTitle}«: ${p.step}`,
      [`za nakup »${p.lotTitle}« je bil ${p.at} zabeležen nov korak: ${p.step}.`],
      { label: 'Odpri dražbo', url: p.url },
    );
  },
  'sale.defaulted': (payload) => {
    const p = templates['sale.defaulted'].parse(payload);
    return message(
      'Neizpolnitev obveznosti kupca',
      [
        `upravitelj je ugotovil, da obveznosti iz nakupa »${p.lotTitle}« niso bile izpolnjene. Varščina zapade v korist stečajne mase.`,
        `Razlog: ${p.reason}`,
      ],
      { label: 'Odpri dražbo', url: p.url },
    );
  },
  'trustee.account_created': (payload) => {
    const p = templates['trustee.account_created'].parse(payload);
    return p.newUser
      ? message(
          'Vaš račun upravitelja je odprt',
          [
            'vaš račun stečajnega upravitelja na Slobidu je odprt.',
            'Za prvo prijavo si nastavite geslo: odprite povezavo, vpišite ta e-poštni naslov in kodo, ki vam jo pošljemo.',
          ],
          { label: 'Nastavite geslo', url: p.url },
        )
      : message(
          'Vaš račun je zdaj račun upravitelja',
          [
            'vaš račun na Slobidu je zdaj račun stečajnega upravitelja.',
            'Prijavite se z obstoječim geslom in odprlo se vam bo okolje za upravitelje.',
          ],
          { label: 'Prijava', url: p.url },
        );
  },
  'trustee.access_requested': (payload) => {
    const p = templates['trustee.access_requested'].parse(payload);
    const facts: [string, string][] = [
      ['Ime', p.name],
      ['E-pošta', p.email],
      ['Telefon', p.phone],
      ['Licenca', p.licenseNumber ?? '–'],
      ['Družba', p.firmName ?? '–'],
      ['Prejeto', p.receivedAt],
    ];
    return message(
      `Prošnja za račun upravitelja: ${p.name}`,
      [
        'stečajni upravitelj prosi za dostop do Slobida.',
        ...(p.message ? [`Sporočilo: ${p.message}`] : []),
        'Licenco preverite na seznamu upraviteljev Ministrstva za pravosodje, nato račun odprete z ukazom create-trustee.',
      ],
      undefined,
      facts,
    );
  },
  'deposit.refunded': (payload) => {
    const p = templates['deposit.refunded'].parse(payload);
    return message(
      'Varščina je vrnjena',
      [`upravitelj je izvedel vračilo varščine ${p.amount} za dražbo »${p.lotTitle}«.`],
      { label: 'Odpri dražbo', url: p.url },
      [['Znesek', p.amount]],
    );
  },
};

/** Validates the payload and renders the email. Throws on unknown template / bad payload. */
export function renderEmail(template: string, payload: unknown): RenderedEmail {
  if (!isTemplateName(template)) throw new Error(`Unknown email template "${template}"`);
  return renderers[template](payload);
}
