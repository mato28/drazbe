# Slobid – design handoff (v3)

Design reference for the Slobid frontend (Next.js). The files in `pages/` are **design reference only**, written in a canvas format (`<x-dc>`, `<sc-for>`, `{{ }}`, inline styles). Do not copy them as-is: rebuild every screen with the project's own components and real data, matching the look exactly. `screenshots/` shows how several screens render.

Live canvas (all screens, clickable): https://claude.ai/artifact/Ch1j8DqXZQRVhHd5gt6rhe

## 1. Public site

| File | Route | Screen |
|---|---|---|
| Landing.html | `/` | Home: hero, next 4 auctions per category (horizontal scroll on mobile), how it works, for trustees, FAQ, footer |
| Seznam.html | `/drazbe` | All auctions. Desktop: filter sidebar + active-filter chips + sort + card grid. Mobile (< 860 px): "Filtri · N" button + chips, sidebar hidden |
| SeznamMobil.html | (reference) | How `/drazbe` looks on a phone |
| FiltriMobil.html | (mobile sheet) | Filter bottom sheet on mobile, batch apply with "Prikaži N dražb" |
| Drazba.html | `/drazbe/[id]` | Auction detail: gallery, details, documents, bids, bidding panel |
| DrazbaNavzdol.html | `/drazbe/[id]` (descending) | Descending auction: current price, next drop + countdown, price ladder, lowest price, "Sprejmi [cena]", one-line rule |
| StanjaPanela.html | (panel states) | Bidding panel states: not registered, upcoming, won (amount due = bid − deposit), waiting for pre-emption, sold (lost, deposit returned) |
| Pogoji.html | `/pogoji`, `/zasebnost`, `/piskotki` | Legal page template: table of contents + sections (text from the lawyer) |

**Filters:** Kategorija → category-specific box (Nepremičnine: vrsta + površina; Vozila: znamka, letnik, km; Stroji: vrsta) → Cena (range + od/do) → Lokacija → Pod cenitvijo (Vse / 10 %+ / 20 %+ / 30 %+, needs appraisal value per auction) → Konec dražbe (Danes / V 7 dneh / Kadarkoli) → Status → Vrsta dražbe. Desktop: results update instantly. Mobile: batch apply.

## 2. Auction registration (bidder)

| File | Route | Screen |
|---|---|---|
| Prijava1.html | `/drazbe/[id]/prijava` | Step 1: accept terms, ZFPPIPP statement, optional pre-emption right, documents to sign (status per document) |
| Podpis.html | `/drazbe/[id]/prijava/podpis/[docId]` | Sign a document: full text, name, SMS code, consent |
| Prijava2.html | `/drazbe/[id]/prijava/varscina` | Step 2: deposit payment details (recipient, IBAN, amount, personal reference, purpose) with copy buttons + UPN QR |
| Prijava3.html | `/drazbe/[id]/prijava/status` | Step 3: waiting for trustee confirmation |

Signature (simple e-signature) must store: verified identity, SMS OTP to verified phone, hash of the exact document version, qualified timestamp, audit trail (time, IP, device, consent), final PDF sealed with the company e-seal, copy emailed to the signer. A per-document setting "qualified signature required" lets the bidder upload a PDF they signed themselves.

## 3. Buyer account

| File | Route | Screen |
|---|---|---|
| Registracija.html | `/registracija` | Step 1: individual/company, name, email, mobile, password, terms |
| Registracija2.html | `/registracija/identiteta` | Step 2: ID upload (front/back), address, tax number, IBAN for deposit refunds (must be in own name) |
| Prijava.html | `/prijava` | Sign in |
| MojeDrazbe.html | `/racun` | My auctions, Aktivne tab: Vodite / Preglasovani / Čaka plačilo varščine, with matching actions |
| MojeDrazbeZakljucene.html | `/racun?tab=zakljucene` | Zaključene tab: Zmagali (amount due + deadline) / Čaka predkupne upravičence / Niste zmagali (deposit returned) |
| Profil.html | `/racun/profil` | Identity status, personal data, refund account, notification settings |

Identity check rules are still being confirmed with the court; build the upload + manual review now, plan SI-PASS / national e-ID sign-in later.

## 4. Trustee portal (desktop app, left menu)

Structure: **trustee → bankruptcy debtors (cases) → auctions**. Debtor data (case no., court, IBAN for deposits) is entered once and used by every auction under it.

| File | Route | Screen |
|---|---|---|
| PortalDolzniki.html | `/portal` | List of the trustee's bankruptcy debtors + "Nov stečajni dolžnik" |
| PortalDolznik.html | `/portal/dolzniki/nov` (modal) | New debtor: name, registration no., tax no., case no. (St), court, IBAN for deposits |
| PortalPodjetje.html | `/portal/dolzniki/[id]` | Debtor details + its auctions + "Nova dražba" |
| PortalNova.html | `/portal/dolzniki/[id]/nova` | New auction: item, photos, documents (each with "Za podpis" toggle), auction terms (ascending) |
| PortalNavzdol.html | (same form) | Auction terms when "Navzdol" is selected: start price, lowest price, decrease amount and interval, optional switch to ascending after first bid |
| PortalDrazba.html | `/portal/drazbe/[id]` | Auction: bidders with reference, deposit, documents signed, status, "Potrdi plačilo" / "Zavrni" |
| PortalPotrdi.html | (modal) | Confirm deposit: amount received, date received, "paid from an account in the bidder's name" |
| PortalZakljucek.html | `/portal/drazbe/[id]/zakljucek` | End of auction: highest bid, pre-emption phase, deposit refunds, link to report |
| PortalZapisnik.html | `/portal/drazbe/[id]/zapisnik` | Auction report (PDF): item, course, all bids with qualified timestamps (ms), best bidder, e-seal, trustee signature |
| PortalKYC.html | `/portal/identitete` | Identity check queue (on hold until rules are confirmed) |
| PortalPregled.html | `/portal/drazbe` | All auctions across debtors + "N varščin čaka na potrditev" notice |

## 4b. Emails

Emaili.html shows the 5 transactional emails: outbid, deposit confirmed, documents to sign, won, deposit returned. Layout: logo, heading, one sentence, grey key/value box, one accent button, footer with company details and a link to notification settings. Build as responsive HTML email templates (max width 560 px).

## 5. Design rules

**Font:** Host Grotesk (Google Fonts), 400/500/600/700/800, for everything. No Inter, no Manrope.

**Colours**
- Ink: `#0B1020`; secondary text `#6B7385`, body grey `#5B6376`, muted UI `#3B4256`
- Page background `#F6F7F9`; cards `#FFFFFF`; borders `#E4E7EC`, dividers `#ECEEF2`, inputs `#D4D8E0`
- Accent `#5B67FF` (primary buttons, "bid" in the logo, switches); links `#3E4BE0`; accent tint `#EEF0FF`
- Success `#15803D` on `#EAF8EF`; warning/pending `#B45309` on `#FFF4E5`; danger `#B42318` on `#FDECEC`; ending soon `#D9480F`

**Shape:** cards 18–20 px radius, 1 px border, no shadow (only the bidding panel and modals get soft shadows); buttons/inputs 10–12 px radius; pills/chips 999 px; segmented controls on `#ECEEF2` with white active segment.

**Numbers:** `font-variant-numeric: tabular-nums`; euro as `162.000 €` (lists) and `162.000,00 €` (payments, report).

**Logo:** text logo "Slo" ink + "bid" accent + small round ink dot, Host Grotesk 800, letter-spacing ≈ -0.8 px. Favicon/app icon "sb" in `assets/favicon/` (README has the `<head>` lines).

**Hero image:** `assets/hero.jpg` on white with `mix-blend-mode: multiply`.

## 6. Copy rule

Minimal copy. Do not add labels, stat pills, counts, trust rows or helper text that are not in the design. Text in [square brackets] is a placeholder; sample prices, names and places are sample data.

## 7. Not designed yet

Legal page texts (from the lawyer), real company details in the footer and emails, and the final identity-check rules.
