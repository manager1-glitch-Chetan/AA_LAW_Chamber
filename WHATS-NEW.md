# AA Law Chambers – v3 (nayi cheezein)

## Login
- Login page par **Demo login IDs** ki list: tap karte hi User ID aur password bhar jaata hai.
- Default password = `username@123` (jaise `admin` / `admin@123`, client `ramesh` / `ramesh@123`).
- List band karne ke liye: User Management → Role Permissions → "Login page par demo User ID / password list dikhayein" ka tick hata dein. Live use se pehle sabke password badal dein.

## Client login (Client Portal)
- Naya role **Client**. Client login sirf apne linked cases dekhta hai – read-only.
- Portal me: Mere Cases (agli tareekh, pichli tareekh par kya hua, poori hearing history), Hearings, Documents, Bills & Payments, Legal Updates, Contact Office.
- Kaunsa section dikhega, ye **Role Permissions → Client** me "View" tick se tay hota hai.
- Client ka login banane ke liye: Client profile → **Create portal login** (ya User Management → Add user → Role: Client → Linked client).
- Staff kisi bhi client ka portal **Client portal preview** button se dekh sakta hai.

## Knowledge R&D
- Naye Acts, amendments, rules, circulars, judgments aur internal research notes.
- Impact (High/Medium/Low), status (New → Under Review → Implemented → Archived), lagoo tareekh, affected cases, attachment, source link.
- Har user ke liye "NEW / unread" tracking, Case Impact view, Timeline view.
- "Clients ko bhi dikhayein" tick karne par update client portal me dikhta hai.
- Sample entries (BNS / BNSS / BSA, Section 12A, NI Act 138 checklist) sirf demo ke liye hain – official gazette se verify karke hi use karein.

## WhatsApp
- **Inbox**: dono taraf ke messages, unread count, filters (Unread / Hearing ≤3 din / Fees due), client ka reply log karna, kisi bhi template se reply.
- **Templates**: naya template banayein – category, language, header, body, footer, buttons, approval status, live WhatsApp preview, variables ek click me.
- **Campaigns**: audience chunein (sab clients / advocate / category / court / hearing N din me / fees baaki / hand-picked), schedule, personalised preview, phir "Send next" se ek-ek karke bhejein ya backend se sab ek saath. Progress, CSV report.
- Backend API (optional): `POST /send`, `GET /status/:id`, `GET /inbox?since=` – details WhatsApp → Setup me.

## Dashboard – date-wise case tracking
- 21 din ki date strip (har din par hearing count) → us din ke cases, recorded proceedings aur due tasks.
- Status groups: Update pending (tareekh nikal gayi, proceeding record nahi), Aaj, Kal, Is hafte, 8–30 din, Next date nahi.
- Date range + CSV export. Har case card se seedha WhatsApp reminder.
- Dashboard par "Legal updates" card.

## Mobile
- Sab naye pages phone par card format me; client ke liye alag bottom navigation.
- Purana data safe hai – app khulte hi naye features apne aap jud jaate hain.

## v3.1 – Business report, date filters, AI Assistant
- **Dashboard → Business report**: Aaj / Kal / Last 7 din / Is mahine / Pichla mahina / Custom date filter.
  "Kaam hua" (hearings attended, naye cases/clients, tasks done, collection, billing, WhatsApp, documents, attendance)
  aur "Pending" (update baaki hearings, aane wali hearings, pending/overdue tasks, fees baaki, next date nahi, missing documents, quotations, WhatsApp replies, checklist, check-in).
- **Aaj ki report** button (dashboard ke upar) → poori report, Print / PDF, WhatsApp share, Copy.
- **Ask AI** (neeche right): app ke data se chat me jawab. Ready-made sawaal, Hinglish/English/Hindi typing,
  🎤 bol kar poochna aur 🔊 jawab sunna (Chrome / Edge). Client login me sirf apne case ki jaankari.
  Optional: User Management → Role Permissions me "AI backend URL" dekar aap apna AI model jod sakte hain (`POST /ask`).

## v3.2 – Ivory & Gold theme (Agarwal & Agarwal Law Chambers)
- Naya logo (login, sidebar, prints, app icon) aur firm name "Agarwal & Agarwal Law Chambers".
- Poora app light theme: Ivory #FBFBF5, Butter #FEED9F aur logo ka gold. Sidebar, cards, tables, modals sab light.
- Cards me halke rang (har KPI apne colour ki soft tint), headings me Cinzel font.
- Naya animated login: floating gold shapes, chalti hui pattern, logo shine, typewriter tagline, live clock,
  rotating feature cards, Admin/Staff ↔ Client switch, floating-label inputs, success animation.
- Dark mode bhi warm gold tones me (moon button).

## v3.3 – Polish
- Dashboard par welcome banner (gold pattern + logo watermark).
- Rangeen KPI cards: har card apne colour me (gold, green, orange, red, blue) solid icon ke saath.
- Naya sidebar: bada logo, user card, icon tiles, gold active pill, live badges (aaj ki hearings, WhatsApp replies, naye legal updates, checklist, overdue invoices) aur "Ask AI" card.
- AI Assistant ab violet–pink rang me.
- Tabs soft pill style me, tables me halki zebra rows.

## v3.4 – Neat & organised
- Sidebar se "Ask AI" card aur user card hata diye; sidebar compact aur saaf. Band group ab sahi se band hote hain.
- Floating "+" button hata kar top bar me "+ New" quick-add menu (New case, client, task, quotation, check-in, search).
- Neeche right me sirf ek button – Ask AI.
- Page-group strip (jaise Staff & Salary) ab halka breadcrumb style; dashboard ke KPI cards wide screen par ek line me 6.
