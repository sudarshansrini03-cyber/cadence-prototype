import { useEffect, useState } from "react";
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  CheckCheck,
  ChevronDown,
  Globe2,
  MessageCircle,
  Moon,
  Phone,
  Sparkles,
  Sun,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Emblem } from "@/components/cadence/emblem";
import { Concierge } from "@/components/cadence/concierge";
import { AutoMatch, CallFirst, Pulse, ShopWhatsApp } from "@/components/cadence/rooms";
import { lakhs, LANGUAGES, LEDGER, type Language } from "@/lib/cadence";

const ROOMS = ["The Pulse", "Call First", "Shop WhatsApp", "Auto-Match"];
const PREVIEWS = [
  { title: "The Pulse", subtitle: "The bigger picture", icon: Activity },
  { title: "Call First", subtitle: "A personal connection", icon: Phone },
  { title: "Shop WhatsApp", subtitle: "A gentle reminder", icon: MessageCircle },
  { title: "Auto-Match", subtitle: "Everything in its place", icon: CheckCheck },
];
export default function App() {
  const [room, setRoom] = useState(0);
  const [language, setLanguage] = useState<Language>("English");
  const [dark, setDark] = useState(false);
  const [themeReady, setThemeReady] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [prompt, setPrompt] = useState("");
  const [ask, setAsk] = useState("");
  const [payment, setPayment] = useState(false);
  const [collectedExtra, setCollectedExtra] = useState(0);
  const [day, setDay] = useState("YOUR DAILY COLLECTIONS");
  useEffect(() => {
    try {
      setDark(localStorage.getItem("cadence-theme") === "dark");
    } catch {
      /* Theme works for this session even without browser storage. */
    }
    setThemeReady(true);
    setDay(
      new Date()
        .toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" })
        .toUpperCase(),
    );
  }, []);
  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
    if (themeReady) {
      try {
        localStorage.setItem("cadence-theme", dark ? "dark" : "light");
      } catch {
        /* Nonessential preference only. */
      }
    }
  }, [dark, themeReady]);
  function navigate(next: number) {
    setRoom(next);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }  function openAsk(text = "") {
    setPrompt(text);
    setAiOpen(true);
  }
  function simulatePayment() {
    if (!payment) {
      setPayment(true);
      setCollectedExtra((old) => old + 36500);
    }
  }
  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <Button
            variant="ghost"
            className="h-auto p-0 hover:bg-transparent"
            onClick={() => navigate(0)}
            aria-label="Cadence home"
          >
            <Emblem className="brand-emblem" />
            <span className="wordmark">CADENCE</span>
          </Button>
          <div className="ml-2 hidden min-[1200px]:block">
            <span className="brand-sync" title="Sample Tally status; live connection pending">
              <span className="status-dot" />
              Tally Sync: Active
            </span>
          </div>
        </div>
        <nav className="path-nav" aria-label="Collections journey">
          {ROOMS.map((name, index) => (
            <div className="flex items-center gap-1" key={name}>
              <Button
                variant="path"
                className="path-link"
                data-current={room === index + 1}
                aria-current={room === index + 1 ? "step" : undefined}
                onClick={() => navigate(index + 1)}
              >
                <span className="path-number">{index + 1}</span>
                {name}
              </Button>
              {index < 3 && <ArrowRight className="path-arrow" />}
            </div>
          ))}
        </nav>
        <div className="top-actions">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" className="language-trigger">
                <Globe2 size={13} />
                {language}
                <ChevronDown size={11} />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {LANGUAGES.map((item) => (
                <DropdownMenuItem key={item} onSelect={() => setLanguage(item)}>
                  {item}
                  {language === item && <CheckCheck className="ml-auto text-primary" />}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
          <span className="top-divider" />
          <div className="theme-switch" aria-label="Color theme">
            <Button
              variant="ghost"
              size="icon"
              title="Royal Ledger · light theme"
              aria-label="Light theme"
              aria-pressed={!dark}
              data-active={!dark}
              onClick={() => setDark(false)}
            >
              <Sun size={14} />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              title="Midnight Sovereign · dark theme"
              aria-label="Dark theme"
              aria-pressed={dark}
              data-active={dark}
              onClick={() => setDark(true)}
            >
              <Moon size={14} />
            </Button>
          </div>
        </div>
      </header>
      {room === 0 ? (
        <main className="threshold room-enter">
          <div className="threshold-seal">
            <Emblem />
          </div>
          <div className="eyebrow">ABC DISTRIBUTORS · {day}</div>
          <h1>
            Cadence — Collections,
            <br />
            <em>on rhythm.</em>
          </h1>
          <p className="welcome-summary">
            <span className="money">{lakhs(LEDGER.outstanding - collectedExtra)}</span> outstanding
            across your shops<span className="summary-dot">·</span>
            <span className="money">{lakhs(LEDGER.collected + collectedExtra)}</span> collected
            today.
          </p>
          <div className="threshold-concierge">
            <form
              className="ask-entry"
              onSubmit={(event) => {
                event.preventDefault();
                openAsk(ask);
              }}
            >
              <Sparkles />
              <input
                aria-label="Ask Cadence from Threshold"
                placeholder="Ask Cadence. Let’s find your next move."
                value={ask}
                onChange={(event) => setAsk(event.target.value)}
                onFocus={() => {
                  if (!ask) openAsk();
                }}
              />
              <Button type="submit" size="icon" aria-label="Open Ask Cadence" title="Ask Cadence">
                <ArrowUpRight />
              </Button>
            </form>
            <div className="prompt-row">
              <Button
                variant="suggestion"
                onClick={() => openAsk("Whom should Meena call first tonight?")}
              >
                Who should we call first?
              </Button>
              <Button
                variant="suggestion"
                onClick={() => openAsk("Draft a polite reminder for Ganesh Provisions")}
              >
                Draft a gentle reminder
              </Button>
              <Button
                variant="suggestion"
                onClick={() => openAsk("Simulate UPI payment for Invoice 1042")}
              >
                Match a payment
              </Button>
            </div>
          </div>
          <Button variant="royal" className="step-inside" onClick={() => navigate(1)}>
            Step Inside
            <ArrowRight />
          </Button>
          <p className="threshold-note">One thing at a time. A little more in harmony.</p>
          <section className="journey-preview" aria-label="Your four rooms">
            {PREVIEWS.map(({ title, subtitle, icon: Icon }) => (
              <div className="journey-item" key={title}>
                <Icon />
                <div>
                  <h3>{title}</h3>
                  <p>{subtitle}</p>
                </div>
              </div>
            ))}
          </section>
        </main>
      ) : null}
      <main className="room" hidden={room === 0}>
        <div hidden={room !== 1} className="room-enter">
          <Pulse next={() => navigate(2)} collectedExtra={collectedExtra} />
        </div>
        <div hidden={room !== 2} className="room-enter">
          <CallFirst
            next={() => navigate(3)}
            onLogPayment={(value) => setCollectedExtra((old) => old + value)}
          />
        </div>
        <div hidden={room !== 3} className="room-enter">
          <ShopWhatsApp
            language={language}
            next={() => navigate(4)}
            payment={payment}
            onPay={simulatePayment}
          />
        </div>
        <div hidden={room !== 4} className="room-enter">
          <AutoMatch payment={payment} home={() => navigate(0)} />
        </div>
      </main>
      <footer className="page-footer">
        <span>Sample ledger · Live Tally connection pending</span>
        <span className="footer-signature">
          <Emblem />
          Considered collections. Lasting relationships.
        </span>
        <span>ABC Distributors</span>
      </footer>
      {room !== 0 && (
        <Button variant="royal" className="floating-ask" onClick={() => openAsk()}>
          <Sparkles />
          Ask Cadence
        </Button>
      )}
      <Concierge
        open={aiOpen}
        onOpenChange={setAiOpen}
        initialPrompt={prompt}
        language={language}
        onLanguageChange={setLanguage}
        onSimulatePayment={simulatePayment}
        onLogPayment={(value) => setCollectedExtra((old) => old + value)}
        onNavigateRoom={navigate}
        onSwitchTheme={(theme) => setDark(theme === "dark")}
        appContext={{
          room: room === 0 ? "Threshold" : ROOMS[room - 1],
          sampleLedger: true,
          outstanding: LEDGER.outstanding - collectedExtra,
          collectedToday: LEDGER.collected + collectedExtra,
          invoice1042: { amount: 36500, paymentReceived: payment },
        }}
      />
    </div>
  );
}
