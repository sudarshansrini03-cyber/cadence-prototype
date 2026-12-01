import { useState } from "react";
import {
  ArrowDownLeft,
  ArrowRight,
  BatteryFull,
  Check,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  FileCheck2,
  MessageCircle,
  Phone,
  Receipt,
  Send,
  ShieldCheck,
  Signal,
  Wallet,
  Wifi,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Emblem } from "./emblem";
import { lakhs, LEDGER, SHOPS, WHATSAPP, type Language } from "@/lib/cadence";

export function RoomHeading({
  number,
  title,
  accent,
  subtitle,
}: {
  number: string;
  title: string;
  accent: string;
  subtitle: string;
}) {
  return (
    <header className="room-heading">
      <div className="eyebrow">ROOM {number} / 04</div>
      <h1>
        {title} <em>{accent}</em>
      </h1>
      <p>{subtitle}</p>
    </header>
  );
}
export function Pulse({ next, collectedExtra }: { next: () => void; collectedExtra: number }) {
  const [aging, setAging] = useState<number | null>(null);
  const bands = ["0–30 Days", "31–60 Days", "60+ Days"];
  return (
    <>
      <RoomHeading
        number="01"
        title="A moment for"
        accent="the big picture."
        subtitle="ABC Distributors · Your collections at a glance"
      />
      <div className="room-kpis">
        <div>
          <div className="kpi-label">
            <Wallet size={13} />
            Total Outstanding
          </div>
          <p className="kpi-value money">{lakhs(LEDGER.outstanding - collectedExtra)}</p>
          <p className="kpi-foot">Across your shops</p>
        </div>
        <div>
          <div className="kpi-label">
            <ArrowDownLeft size={13} />
            Collected Today
          </div>
          <p className="kpi-value money" data-positive="true">
            {lakhs(LEDGER.collected + collectedExtra)}
          </p>
          <p className="kpi-foot">A little closer to settled.</p>
        </div>
      </div>
      <section className="aging-area">
        <div className="section-caption">
          <span className="eyebrow">THE AGE OF YOUR RECEIVABLES</span>
          <span>Outstanding balance</span>
        </div>
        <div className="aging-grid">
          {LEDGER.aging.map((amount, index) => (
            <Button
              variant="outline"
              className="aging-pillar"
              data-active={aging === index}
              key={amount}
              onClick={() => setAging(aging === index ? null : index)}
              aria-pressed={aging === index}
            >
              <ArrowRight />
              <span className="money">{lakhs(amount)}</span>
              <span className="aging-label">{bands[index]}</span>
            </Button>
          ))}
        </div>
        {aging !== null && (
          <div className="aging-detail">
            <span>
              {aging === 0
                ? "Within the current payment cycle."
                : aging === 1
                  ? "Lakshmi Stores, Ganesh Provisions, Annapoorna Traders and Mahadev Agencies need a follow-up."
                  : "Long-overdue balances need a personal conversation."}
            </span>
            <Button variant="link" onClick={next}>
              Review shops
              <ArrowRight />
            </Button>
          </div>
        )}
      </section>
      <div className="room-footer">
        <Button variant="royal" onClick={next}>
          Proceed to Evening Calls
          <ArrowRight />
        </Button>
      </div>
    </>
  );
}
export function CallFirst({
  next,
  onLogPayment,
}: {
  next: () => void;
  onLogPayment: (value: number) => void;
}) {
  const [selected, setSelected] = useState(0);
  const [action, setAction] = useState<"call" | "reminder" | "cash" | null>(null);
  const [notes, setNotes] = useState<Record<number, string>>({});
  const [paid, setPaid] = useState<Record<number, number>>({});
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState("Cash");
  const [callNote, setCallNote] = useState("");
  const shop = SHOPS[selected];
  function finish(message: string) {
    setNotes((old) => ({ ...old, [selected]: message }));
    setAction(null);
  }
  return (
    <>
      <RoomHeading
        number="02"
        title="One conversation."
        accent="One step closer."
        subtitle="Meena’s evening calls · Four shops to follow up"
      />
      <div className="queue">
        {SHOPS.map((item, index) => (
          <article className="shop-card" data-active={selected === index} key={item.name}>
            <div className="shop-summary">
              <Button
                variant="path"
                className="shop-select"
                onClick={() => setSelected(index)}
                aria-expanded={selected === index}
              >
                <span className="shop-index">0{index + 1}</span>
                <span>
                  <span className="shop-name">{item.name}</span>
                  <span className="shop-note" data-status={item.status}>
                    {item.note}
                  </span>
                </span>
              </Button>
              <div className="shop-amount money">
                {lakhs(item.amount - (paid[index] ?? 0))}
                <div className="shop-days">{item.days} days overdue</div>
              </div>
            </div>
            {selected === index && (
              <div className="shop-actions">
                <Button
                  onClick={() => {
                    setAction("call");
                    setCallNote("");
                  }}
                >
                  <Phone />
                  Call
                </Button>
                <Button variant="outline" onClick={() => setAction("reminder")}>
                  <Send />
                  Send Polite Reminder
                </Button>
                <Button
                  variant="ghost"
                  onClick={() => {
                    setAction("cash");
                    setAmount("");
                  }}
                >
                  <Receipt />
                  Log Cash/Cheque
                </Button>
              </div>
            )}
            {notes[index] && (
              <p className="shop-action-status" role="status">
                {notes[index]}
              </p>
            )}
          </article>
        ))}
      </div>
      <div className="room-footer">
        <Button variant="royal" onClick={next}>
          Visit Shop WhatsApp
          <ArrowRight />
        </Button>
      </div>
      <Dialog
        open={action !== null}
        onOpenChange={(open) => {
          if (!open) setAction(null);
        }}
      >
        <DialogContent>
          <DialogTitle>
            {action === "call"
              ? `Call ${shop?.name}`
              : action === "reminder"
                ? "A polite follow-up"
                : "Log a payment"}
          </DialogTitle>
          <DialogDescription>{shop?.name} · Sample ledger</DialogDescription>
          {action === "call" && (
            <>
              <p className="modal-note">
                No shop phone number is connected. Add a note after your conversation.
              </p>
              <label className="field">
                <span>Call note</span>
                <textarea
                  placeholder="Payment promise or follow-up note…"
                  value={callNote}
                  onChange={(event) => setCallNote(event.target.value)}
                />
              </label>
              <Button
                disabled={!callNote.trim()}
                onClick={() => finish(`Call noted: ${callNote.trim()}`)}
              >
                Save call note
              </Button>
            </>
          )}
          {action === "reminder" && (
            <>
              <p className="modal-note">
                Hello {shop?.name}, a gentle reminder about your outstanding balance of{" "}
                {lakhs((shop?.amount ?? 0) - (paid[selected] ?? 0))}. Please let us know a
                convenient date to settle it. Thank you for your continued partnership. — ABC
                Distributors
              </p>
              <p className="modal-note">
                WhatsApp is not connected. This reminder will be saved as a draft only.
              </p>
              <Button onClick={() => finish("Polite reminder draft saved. Not sent.")}>
                <Send />
                Save reminder draft
              </Button>
            </>
          )}
          {action === "cash" && (
            <form
              className="settings-fields"
              onSubmit={(event) => {
                event.preventDefault();
                const value = Number(amount);
                if (
                  !Number.isFinite(value) ||
                  value <= 0 ||
                  value > (shop?.amount ?? 0) - (paid[selected] ?? 0)
                )
                  return;
                setPaid((old) => ({ ...old, [selected]: (old[selected] ?? 0) + value }));
                onLogPayment(value);
                finish(
                  `${method} payment of ₹${value.toLocaleString("en-IN")} logged in this sample ledger.`,
                );
              }}
            >
              <label className="field">
                <span>Payment method</span>
                <select value={method} onChange={(event) => setMethod(event.target.value)}>
                  <option>Cash</option>
                  <option>Cheque</option>
                </select>
              </label>
              <label className="field">
                <span>Amount (₹)</span>
                <input
                  aria-label="Payment amount"
                  type="number"
                  min="1"
                  max={(shop?.amount ?? 0) - (paid[selected] ?? 0)}
                  required
                  value={amount}
                  onChange={(event) => setAmount(event.target.value)}
                />
              </label>
              <Button type="submit">
                <Check />
                Log payment
              </Button>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
export function ShopWhatsApp({
  language,
  next,
  payment,
  onPay,
}: {
  language: Language;
  next: () => void;
  payment: boolean;
  onPay: () => void;
}) {
  const content = WHATSAPP[language];
  const [reply, setReply] = useState("");
  const [dateOpen, setDateOpen] = useState(false);
  const [date, setDate] = useState("");
  const [today] = useState(() => "");
  return (
    <>
      <RoomHeading
        number="03"
        title="A gentle nudge."
        accent="In their language."
        subtitle="ABC Distributors → Lakshmi Stores"
      />
      <div className="phone">
        <div className="phone-status">
          <span>9:41</span>
          <div>
            <Signal />
            <Wifi />
            <BatteryFull />
          </div>
        </div>
        <div className="phone-header">
          <ChevronLeft />
          <div className="phone-avatar">ABC</div>
          <div>
            <h3>ABC Distributors</h3>
            <p>Verified business</p>
          </div>
          <ShieldCheck className="ml-auto" />
        </div>
        <div className="phone-content">
          <p className="phone-date">TODAY</p>
          <div className="message-bubble">
            <h4>{content.greeting}</h4>
            <p>{content.message}</p>
            <div className="message-time">
              9:41 AM
              <CheckCheck />
            </div>
          </div>
          <div className="phone-replies">
            <Button
              onClick={() => {
                onPay();
                setReply("Sample UPI payment of ₹36,500 received. Thank you!");
              }}
              disabled={payment}
            >
              <Wallet />
              {payment ? "Payment received ✓" : content.pay}
            </Button>
            <Button variant="outline" onClick={() => setDateOpen(true)}>
              {content.date}
            </Button>
            <Button
              variant="outline"
              onClick={() =>
                setReply(
                  "Callback requested. ABC Distributors will see your request in this preview.",
                )
              }
            >
              <Phone />
              {content.call}
            </Button>
          </div>
          {reply && (
            <div className="phone-reply" role="status">
              {reply}
            </div>
          )}
        </div>
        <div className="phone-bottom" />
      </div>
      <p className="phone-caption">
        Invoice #1042 · <span className="money">₹36,500</span> · Due 25 Nov · {language}
      </p>
      <div className="room-footer">
        <Button variant="royal" onClick={next}>
          Continue to Auto-Match
          <ArrowRight />
        </Button>
      </div>
      <Dialog open={dateOpen} onOpenChange={setDateOpen}>
        <DialogContent>
          <DialogTitle>A date that works for you</DialogTitle>
          <DialogDescription>Your payment promise for Invoice #1042.</DialogDescription>
          <form
            className="settings-fields"
            onSubmit={(event) => {
              event.preventDefault();
              if (!date) return;
              setReply(
                `Payment promised for ${new Date(`${date}T12:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" })}. Thank you for letting us know.`,
              );
              setDateOpen(false);
            }}
          >
            <label className="field">
              <span>Payment date</span>
              <input
                aria-label="Payment date"
                type="date"
                min={today || undefined}
                required
                value={date}
                onChange={(event) => setDate(event.target.value)}
              />
            </label>
            <Button type="submit">
              Confirm date
              <Check />
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
export function AutoMatch({ payment, home }: { payment: boolean; home: () => void }) {
  const [matched, setMatched] = useState(false);
  const [checkOpen, setCheckOpen] = useState(false);
  const [resolved, setResolved] = useState(false);
  const [selectedInvoice, setSelectedInvoice] = useState("1043");
  const receipts = [
    { invoice: "1040", shop: "Ganesh Provisions", amount: 25000 },
    { invoice: "1038", shop: "Annapoorna Traders", amount: 18000 },
    ...(payment ? [{ invoice: "1042", shop: "Lakshmi Stores", amount: 36500 }] : []),
  ];
  return (
    <>
      <RoomHeading
        number="04"
        title="Every receipt."
        accent="In its right place."
        subtitle="UPI receipts → Tally invoices · Sample reconciliation"
      />
      <div className="reconcile">
        <section className="reconcile-matches">
          <div className="section-caption">
            <span className="eyebrow">{matched ? "MATCHED RECEIPTS" : "READY TO MATCH"}</span>
            <span>{receipts.length} receipts</span>
          </div>
          {receipts.map((receipt) => (
            <div className={`match-row ${matched ? "matched" : ""}`} key={receipt.invoice}>
              <div className="receipt">
                <h3>UPI receipt</h3>
                <span className="money">₹{receipt.amount.toLocaleString("en-IN")}</span>
                <p>{receipt.shop}</p>
              </div>
              <div className="match-link">{matched ? <CircleCheck /> : <ArrowRight />}</div>
              <div className="invoice">
                <h3>Invoice #{receipt.invoice}</h3>
                <span className="money">₹{receipt.amount.toLocaleString("en-IN")}</span>
                <p>{matched ? "Matched · Ready for Tally" : "Exact amount match"}</p>
              </div>
            </div>
          ))}
          {matched ? (
            <p className="match-complete" role="status">
              <CheckCheck />
              {receipts.length} receipts matched in the sample ledger
            </p>
          ) : (
            <div className="room-footer">
              <Button variant="royal" onClick={() => setMatched(true)}>
                <FileCheck2 />
                Match {receipts.length} receipts
              </Button>
            </div>
          )}
        </section>
        <aside className="check-area">
          <h3>
            <InfoIcon />
            Please Check
          </h3>
          {resolved ? (
            <div className="check-item">
              <p className="text-success" role="status">
                ₹12,000 assigned to Invoice #{selectedInvoice}.
              </p>
              <p>Ready for accountant review.</p>
            </div>
          ) : (
            <div className="check-item">
              <span className="money">₹12,000</span>
              <p>
                Mahadev Agencies
                <br />
                Two possible invoices. A little human judgment needed.
              </p>
              <Button variant="outline" onClick={() => setCheckOpen(true)}>
                Review payment
                <ChevronRight />
              </Button>
            </div>
          )}
        </aside>
      </div>
      <div className="room-footer">
        <Button variant="ghost" onClick={home}>
          <Emblem />
          Back to the Threshold
        </Button>
      </div>
      <Dialog open={checkOpen} onOpenChange={setCheckOpen}>
        <DialogContent>
          <DialogTitle>A little human judgment</DialogTitle>
          <DialogDescription>Mahadev Agencies · ₹12,000 UPI receipt</DialogDescription>
          <label className="field">
            <span>Assign to invoice</span>
            <select
              value={selectedInvoice}
              onChange={(event) => setSelectedInvoice(event.target.value)}
            >
              <option value="1043">Invoice #1043 · ₹12,000 · 20 Nov</option>
              <option value="1044">Invoice #1044 · ₹12,000 · 22 Nov</option>
            </select>
          </label>
          <p className="modal-note">
            This assignment is saved in the sample session. Tally is not updated.
          </p>
          <Button
            onClick={() => {
              setResolved(true);
              setCheckOpen(false);
            }}
          >
            <Check />
            Confirm match
          </Button>
        </DialogContent>
      </Dialog>
    </>
  );
}
function InfoIcon() {
  return <Receipt />;
}
