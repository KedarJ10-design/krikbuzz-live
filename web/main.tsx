import {
  useState,
  useEffect,
  useRef,
  type FormEvent,
  type ReactNode,
} from "react"
import { createRoot } from "react-dom/client"
import {
  Activity,
  ArrowRight,
  ArrowUp,
  Bell,
  BellRing,
  ChevronDown,
  ChevronRight,
  Check,
  LogOut,
  MessageCircle,
  Mic,
  Radio,
  Send,
  ShieldCheck,
  Sparkles,
  Target,
  Trophy,
  UserRound,
  UsersRound,
  WifiOff,
  X,
  Zap,
} from "lucide-react"
import "@fontsource-variable/manrope"
import "@fontsource/barlow-condensed/latin-600.css"
import "@fontsource/barlow-condensed/latin-700.css"
import "@fontsource/barlow-condensed/latin-700-italic.css"
import india from "flag-icons/flags/4x3/in.svg"
import australia from "flag-icons/flags/4x3/au.svg"
import { Stadium } from "./Stadium"
import {
  request,
  session,
  useLive,
  base,
  type Snapshot,
  type Delivery,
  type Match,
  type Pick,
} from "./live"
import "./style.css"

type Live = ReturnType<typeof useLive>
type DialogName = "login" | "signup" | "ask" | "account" | "alerts" | null
type Tab = "Commentary" | "Scorecard" | "Leaderboard"
const names = { IND: "India", AUS: "Australia" }
function badge(b: Delivery) {
  return b.wicket
    ? "red"
    : b.batRuns === 6
      ? "purple"
      : b.batRuns === 4
        ? "green"
        : b.extras
          ? "gold"
          : ""
}
const flag = (team: "IND" | "AUS") => (
  <img className="flag" alt="" src={team === "IND" ? india : australia} />
)
function situation(m: Match) {
  if (m.ended) return m.result
  if (m.target)
    return (
      "Australia need " +
      (m.target - m.runs) +
      " runs from " +
      (120 - m.legalBalls) +
      " balls"
    )
  return "India won the toss and chose to bat"
}
function Hero({
  d,
  status,
  stamp,
}: {
  d: Snapshot
  status: string
  stamp: number
}) {
  const m = d.match
  const other = m.team === "IND" ? "AUS" : "IND"
  const recent = d.balls
    .filter((b) => b.game === m.game && b.innings === m.innings)
    .slice(-12)
  return (
    <section className="hero" aria-label="Live scoreboard">
      <Stadium />
      <div className="heroBody">
        <div className="eyebrow">
          <span className={"live " + (status === "Live" ? "" : "muted")}>
            <i />
            {status}
          </span>
          <span>T20</span>
          <b>•</b>Match {String(m.game).padStart(2, "0")}
          <b>•</b>
          {m.innings === 1 ? "1st" : "2nd"} innings
        </div>
        <div className="teams" aria-live="polite" aria-atomic="true">
          <div className="batting">
            {flag(m.team)}
            <strong>{m.team}</strong>
            <span className="score">
              {m.runs}
              <em>/</em>
              {m.wickets}
            </span>
            <span className="overs">({m.overs})</span>
          </div>
          <div className="vs">vs</div>
          <div className="opponent">
            {flag(other)}
            <strong>{other}</strong>
            {m.target ? (
              <span>
                {m.target - 1}/{d.first?.wickets}
              </span>
            ) : (
              <small>Yet to bat</small>
            )}
          </div>
        </div>
        <div className="situation">
          <span>{situation(m)}</span>
          <span className="rate">
            CRR <b>{m.legalBalls ? m.runRate.toFixed(2) : "—"}</b>
          </span>
        </div>
      </div>
      <div className="strip">
        <span>Recent balls</span>
        <div className="chips">
          {recent.map((b, i) => (
            <span
              className={
                "chipWrap " +
                (i && recent[i - 1].over !== b.over ? "split" : "")
              }
              key={b.seq}
            >
              <span
                className={"chip " + badge(b)}
                title={"Delivery " + b.seq + " · " + b.commentary}
              >
                {b.outcome}
              </span>
            </span>
          ))}
          {!recent.length && "Waiting for the first ball"}
        </div>
        <span className="sync">
          <Radio size={15} />{" "}
          {status === "Live"
            ? "Live simulation"
            : stamp
              ? "Saved " + new Date(stamp).toLocaleTimeString()
              : status}
        </span>
      </div>
    </section>
  )
}

function Batting({
  m,
  full = false,
}: {
  m: Snapshot["match"] | NonNullable<Snapshot["first"]>
  full?: boolean
}) {
  const rows = m.batters
    .map((p, i) => ({ ...p, i }))
    .filter((p) =>
      full
        ? p.i <= m.wickets + 1
        : !p.out && (p.i === m.striker || p.i === m.partner),
    )
  return (
    <div className="batTable">
      <table>
        <thead>
          <tr>
            <th>Batter</th>
            <th>R</th>
            <th>B</th>
            <th>4s</th>
            <th>6s</th>
            <th>SR</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((p) => (
            <tr key={p.name}>
              <td>
                {p.name}
                {!m.ended && m.striker === p.i && (
                  <span className="bat" aria-label="On strike">
                    *
                  </span>
                )}
                {full && <small>{p.out ? "bowled" : "not out"}</small>}
              </td>
              <td>
                <b>{p.runs}</b>
              </td>
              <td>{p.balls}</td>
              <td>{p.fours}</td>
              <td>{p.sixes}</td>
              <td>{p.balls ? ((100 * p.runs) / p.balls).toFixed(1) : "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {full && (
        <div className="total">
          <span>
            Extras <b>{m.extras}</b>
          </span>
          <span>
            Total{" "}
            <b>
              {m.runs}/{m.wickets}
            </b>{" "}
            ({m.overs})
          </span>
        </div>
      )}
    </div>
  )
}
function Feed({ d }: { d: Snapshot }) {
  const [only, setOnly] = useState(false)
  const [count, setCount] = useState(12)
  const m = d.match
  const balls = d.balls
    .filter((b) => !only || b.wicket || b.batRuns >= 4)
    .reverse()
  return (
    <>
      <div className="miniScore">
        <Batting m={m} />
        <div className="bowler">
          <span>Bowling</span>
          <strong>{m.bowler}</strong>
          {m.freeHit && <b>Free hit</b>}
        </div>
      </div>
      <div className="sectionHead">
        <h2>Ball by ball</h2>
        <button
          className={"smallToggle " + (only ? "active" : "")}
          aria-pressed={only}
          onClick={() => setOnly(!only)}
        >
          <Zap size={14} />
          Highlights
        </button>
      </div>
      <div className="feed">
        {!balls.length && (
          <p className="empty">
            No {only ? "boundaries or wickets" : "deliveries"} in the recent
            feed yet.
          </p>
        )}
        {balls.slice(0, count).map((b, i) => (
          <div key={b.seq}>
            {(b.complete || b.match?.ended) && (
              <div className="over">
                <strong>
                  {b.match?.ended
                    ? "Innings complete"
                    : "End of over " + b.over}
                </strong>
                <span>
                  {b.overRuns} runs · {b.team} {b.score.runs}/{b.score.wickets}
                </span>
              </div>
            )}
            <article className="delivery">
              <time>{b.label}</time>
              <span className={"chip " + badge(b)}>{b.outcome}</span>
              <div>
                <h3>
                  {b.bowler} <span>to</span> {b.batter}{" "}
                  {i === 0 && b.seq === m.seq && <small>Latest</small>}
                </h3>
                <p>
                  {b.commentary}{" "}
                  {b.ai && (
                    <span className="aiMark" title="AI commentary">
                      <Sparkles size={13} /> AI
                    </span>
                  )}
                </p>
              </div>
            </article>
          </div>
        ))}
        {count < balls.length && (
          <button className="more" onClick={() => setCount(count + 12)}>
            Earlier deliveries <ChevronDown size={15} />
          </button>
        )}
      </div>
    </>
  )
}
function Card({ d }: { d: Snapshot }) {
  const m = d.match
  return (
    <div className="tables">
      <h2 className="sr-only">Scorecard and innings highlights</h2>
      {d.summaries.map((s) => (
        <div className="recap" key={s.game + "-" + s.innings}>
          <h3>
            <Sparkles size={17} /> Match {s.game} · Innings {s.innings}{" "}
            highlights
          </h3>
          {s.lines.map((line) => (
            <p key={line}>{line}</p>
          ))}
        </div>
      ))}
      {[m, ...(m.innings === 2 && d.first ? [d.first] : [])].map((team) => (
        <section key={team.team}>
          <h2>
            {flag(team.team)} {names[team.team]}{" "}
            <span>
              {team.runs}/{team.wickets}
            </span>
          </h2>
          <Batting m={team} full />
        </section>
      ))}
      {m.innings === 1 && <p className="empty">Australia are yet to bat.</p>}
    </div>
  )
}
function Leaders({ d }: { d: Snapshot }) {
  return (
    <div className="tables">
      <div className="sectionHead">
        <h2>
          <Trophy size={20} />
          Match {d.match.game} standings
        </h2>
      </div>
      <p className="hint">
        10 points for an exact pick, 3 for a neighbouring range. Standings reset
        each match.
      </p>
      {d.standings.length ? (
        <table className="ranking">
          <thead>
            <tr>
              <th>Rank · Fan</th>
              <th>Picks</th>
              <th>Hits</th>
              <th>Points</th>
            </tr>
          </thead>
          <tbody>
            {d.standings.map((r) => (
              <tr key={r.id}>
                <td>
                  #{r.rank}　{r.name}
                  {r.id === d.user?.id ? " (you)" : ""}
                </td>
                <td>{r.picks}</td>
                <td>{r.hits}</td>
                <td>
                  <b>{r.points}</b>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="empty">
          No scores yet. Make your first pick and check back after that over.
        </p>
      )}
    </div>
  )
}
function Predictions({
  d,
  live,
  login,
}: {
  d: Snapshot
  live: Live
  login: () => void
}) {
  const target = d.match.open
  const selected = d.picks.find(
    (p) =>
      p.game === target?.game &&
      p.innings === target.innings &&
      p.over === target.over,
  )
  const latest = d.picks.filter((p) => p.points !== null).at(-1)
  const [choice, setChoice] = useState("")
  const [pending, setPending] = useState(false)
  const [error, setError] = useState("")
  useEffect(() => {
    setChoice("")
    setError("")
  }, [target?.game, target?.innings, target?.over])
  async function lock() {
    if (!d.user) return login()
    if (!choice || !target) return
    setPending(true)
    setError("")
    try {
      const pick: Pick = await request(base + "/predictions", {
        ...target,
        bucket: choice,
      })
      live.setData((p) => p && { ...p, picks: [...p.picks, pick] })
    } catch (e: any) {
      setError(e.message)
      live.reload()
    } finally {
      setPending(false)
    }
  }
  return (
    <section className="panel predict">
      <div className="title">
        <h2>
          <Target />
          Predict the over
        </h2>
        <span className="points">
          <Zap size={14} />
          +10 pts
        </span>
      </div>
      {target ? (
        <>
          <p>
            How many runs in <b>over {target.over}</b>
            {target.innings !== d.match.innings ? " of the next innings" : ""}?
          </p>
          <div className="choices">
            {["0-5", "6-10", "11+"].map((b) => (
              <button
                key={b}
                disabled={!!selected || pending}
                className={(selected?.bucket || choice) === b ? "picked" : ""}
                aria-pressed={(selected?.bucket || choice) === b}
                onClick={() => setChoice(b)}
              >
                {b.replace("-", "–")}
              </button>
            ))}
          </div>
          <button
            className="primary"
            onClick={lock}
            disabled={
              !!selected ||
              pending ||
              live.status !== "Live" ||
              (!!d.user && !choice)
            }
          >
            {selected ? (
              <>
                <Check size={17} />
                Prediction locked
              </>
            ) : pending ? (
              "Sending…"
            ) : d.user ? (
              <>
                Lock prediction <ArrowRight size={16} />
              </>
            ) : (
              <>
                Sign in to predict <ArrowRight size={17} />
              </>
            )}
          </button>
        </>
      ) : (
        <p>Last over in play. Picks reopen next innings.</p>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {latest && (
        <div className="earned">
          Over {latest.over} · You picked {latest.bucket}
          <b>+{latest.points} pts</b>
        </div>
      )}
    </section>
  )
}
function Chat({
  d,
  login,
  online,
}: {
  d: Snapshot
  login: () => void
  online: boolean
}) {
  const [draft, setDraft] = useState("")
  const [waiting, setWaiting] = useState(false)
  const [error, setError] = useState("")
  const list = useRef<HTMLDivElement>(null)
  const pinned = useRef(true)
  useEffect(() => {
    const el = list.current
    if (el && pinned.current) el.scrollTop = el.scrollHeight
  }, [d.messages])
  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!d.user) return login()
    if (!draft.trim() || waiting) return
    setError("")
    setWaiting(true)
    try {
      await request(base + "/chat", { text: draft })
      setDraft("")
      pinned.current = true
    } catch (e: any) {
      setError(e.message)
    } finally {
      setWaiting(false)
    }
  }
  return (
    <section className="panel chat" id="chat">
      <div className="title">
        <h2>
          <MessageCircle />
          Fan chat
        </h2>
        <span className="safe" title="AI moderation">
          <ShieldCheck size={15} /> Moderated
        </span>
      </div>
      <div
        className="messages"
        ref={list}
        role="log"
        aria-label="Fan messages"
        onScroll={(e) => {
          const el = e.currentTarget
          pinned.current = el.scrollHeight - el.clientHeight - el.scrollTop < 50
        }}
      >
        {!d.messages.length && (
          <div className="noChat">
            <UsersRound />
            <b>Start the conversation</b>
            <span>Share your take on the match.</span>
          </div>
        )}
        {d.messages.map((m) => (
          <div className="message" key={m.id}>
            <span className={"avatar c" + (m.fan % 4)}>
              {m.name[0].toUpperCase()}
            </span>
            <div>
              <b>{m.name}</b>
              <time>
                {new Date(m.sent).toLocaleTimeString([], {
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </time>
              <p>{m.text}</p>
            </div>
          </div>
        ))}
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {d.user ? (
        <form className="composer" onSubmit={submit}>
          <input
            maxLength={300}
            readOnly={waiting}
            aria-label="Chat message"
            placeholder="Say something…"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
          />
          <button
            aria-label="Send chat"
            disabled={!online || waiting || !draft.trim()}
          >
            <Send size={17} />
          </button>
        </form>
      ) : (
        <button className="chatLogin" onClick={login}>
          Sign in to chat <Send size={16} />
        </button>
      )}
    </section>
  )
}

function Modal({
  title,
  close,
  children,
}: {
  title: string
  close: () => void
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const opener = document.activeElement
    const dialog = ref.current
    dialog?.showModal()
    return () => {
      dialog?.close()
      if (opener instanceof HTMLElement) opener.focus({ preventScroll: true })
    }
  }, [])
  return (
    <dialog
      ref={ref}
      onCancel={close}
      aria-label={title}
      onClick={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <div className="modalInner">
        <div className="title">
          <h2>{title}</h2>
          <button className="icon" aria-label="Close" onClick={close}>
            <X size={22} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}
function Auth({
  mode,
  set,
  live,
}: {
  mode: DialogName
  set: (s: DialogName) => void
  live: Live
}) {
  const signup = mode === "signup"
  const [error, setError] = useState("")
  const [pending, setPending] = useState(false)
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setPending(true)
    setError("")
    try {
      const auth = await request(
        "/api/auth/" + mode,
        Object.fromEntries(new FormData(e.currentTarget)),
      )
      session(auth.token)
      live.reload()
      set(null)
    } catch (e: any) {
      setError(e.message)
    } finally {
      setPending(false)
    }
  }
  return (
    <Modal
      title={signup ? "Join Krikbuzz" : "Welcome back"}
      close={() => set(null)}
    >
      <p className="hint">Make predictions, earn points and chat with fans.</p>
      <form className="auth" onSubmit={submit}>
        {signup && (
          <label>
            Display name
            <input
              name="name"
              autoComplete="nickname"
              required
              maxLength={40}
            />
          </label>
        )}
        <label>
          Email
          <input type="email" name="email" autoComplete="email" required />
        </label>
        <label>
          Password
          <input
            type="password"
            name="password"
            autoComplete={signup ? "new-password" : "current-password"}
            placeholder="6 or more characters"
            required
            minLength={6}
            maxLength={128}
          />
        </label>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <button disabled={pending} className="primary">
          {pending ? "Please wait…" : signup ? "Create account" : "Sign in"}
        </button>
      </form>
      <button
        className="switch"
        onClick={() => {
          setError("")
          set(signup ? "login" : "signup")
        }}
      >
        {signup ? "Already a fan? Sign in" : "New here? Create account"}
      </button>
    </Modal>
  )
}
function Ask({ close, d }: { close: () => void; d: Snapshot }) {
  const [q, setQ] = useState("")
  const [result, setResult] = useState("")
  const [pending, setPending] = useState(false)
  const [listening, setListening] = useState(false)
  const voice = useRef<any>(null)
  const Recognition =
    (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition
  useEffect(
    () => () => {
      voice.current?.abort()
    },
    [],
  )
  function speak() {
    try {
      if (listening) return voice.current?.stop()
      const r = (voice.current = new Recognition())
      r.lang = "en-IN"
      r.onresult = (e: any) => setQ(e.results[0][0].transcript.slice(0, 250))
      r.onerror = (e: { error: string }) => {
        setListening(false)
        setResult(
          e.error === "not-allowed"
            ? "Microphone access blocked. Type your question instead."
            : "Couldn’t hear that. Type your question instead.",
        )
      }
      r.onend = () => setListening(false)
      setResult("")
      setListening(true)
      r.start()
    } catch {
      setListening(false)
      setResult("Microphone unavailable. Type your question instead.")
    }
  }
  async function ask(text: string) {
    if (!text.trim() || pending) return
    setQ(text)
    setPending(true)
    setResult("")
    try {
      setResult((await request(base + "/ask", { question: text })).answer)
    } catch {
      setResult("Ask is temporarily unavailable.")
    } finally {
      setPending(false)
    }
  }
  return (
    <Modal title="Ask the match" close={close}>
      <p className="hint">Answers use recorded deliveries from this game.</p>
      <div className="prompts">
        {[
          "Who is the top scorer?",
          "What is the run rate?",
          "What happened on the last ball?",
        ].map((t) => (
          <button key={t} onClick={() => ask(t)}>
            {t}
            <ChevronRight size={15} />
          </button>
        ))}
      </div>
      <form
        className="composer"
        onSubmit={(e) => {
          e.preventDefault()
          ask(q)
        }}
      >
        <input
          required
          maxLength={250}
          aria-label="Question"
          placeholder={listening ? "Listening…" : "Ask a question…"}
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        {Recognition && (
          <button
            type="button"
            className="mic"
            disabled={pending}
            aria-label={listening ? "Stop microphone" : "Use microphone"}
            aria-pressed={listening}
            onClick={speak}
          >
            <Mic size={18} />
          </button>
        )}
        <button disabled={pending || !q.trim()} aria-label="Ask">
          <ArrowUp size={19} />
        </button>
      </form>
      <div aria-live="polite">
        {listening && (
          <span className="sr-only">Listening for your question</span>
        )}
        {(result || pending) && (
          <div className="answer">
            <Sparkles size={18} />
            {pending ? "Checking the scorecard…" : result}
          </div>
        )}
      </div>
    </Modal>
  )
}
function Alerts({ d, close }: { d: Snapshot; close: () => void }) {
  const [message, setMessage] = useState("")
  const [enabled, setEnabled] = useState(false)
  const [busy, setBusy] = useState(true)
  const supported =
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window
  useEffect(() => {
    if (!supported) return
    let active = true
    const timer = window.setTimeout(() => {
      if (active)
        setMessage(
          "Alerts are taking longer than usual. Reload the page and try again.",
        )
    }, 8000)
    navigator.serviceWorker.ready
      .then((r) => r.pushManager.getSubscription())
      .then((s) => {
        if (active) {
          setMessage("")
          setEnabled(!!s)
          setBusy(false)
        }
      })
      .catch(() => {
        if (active) setMessage("Unable to check alerts. Reload to try again.")
      })
      .finally(() => clearTimeout(timer))
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [])
  async function toggle() {
    if (busy) return
    setBusy(true)
    try {
      if (!enabled && (await Notification.requestPermission()) !== "granted")
        return setMessage(
          "Allow notifications in your browser settings to get alerts.",
        )
      const reg = await navigator.serviceWorker.ready
      const current = await reg.pushManager.getSubscription()
      if (current) {
        await request(base + "/push", {
          endpoint: current.endpoint,
          remove: true,
        })
        await current.unsubscribe()
        setEnabled(false)
        setMessage("Wicket alerts are off.")
      } else {
        const s = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: d.publicKey,
        })
        try {
          await request(base + "/push", s.toJSON())
        } catch (e) {
          await s.unsubscribe()
          throw e
        }
        setEnabled(true)
        setMessage("Wicket alerts are on.")
      }
    } catch {
      setMessage(
        "Couldn’t change notifications on this device. Please try again.",
      )
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal title="Wicket alerts" close={close}>
      <p className="hint">
        {supported
          ? "Get a notification on this device when a wicket falls, even with the match in the background."
          : "Push alerts need a supported browser on HTTPS or localhost."}
      </p>
      {supported && (
        <button className="primary" disabled={busy} onClick={toggle}>
          <BellRing size={18} />
          {enabled ? "Turn off alerts" : "Enable wicket alerts"}
        </button>
      )}
      <p role="status">{message}</p>
    </Modal>
  )
}

function App() {
  const live = useLive()
  const { data: d, status } = live
  const [modal, set] = useState<DialogName>(null)
  const [tab, select] = useState<Tab>("Commentary")
  function jump(next: Tab) {
    select(next)
    document.getElementById("match")?.scrollIntoView({ behavior: "instant" })
  }
  const login = () => set("login")
  const close = () => set(null)
  async function logout() {
    try {
      await request("/api/auth/logout", {})
    } catch {}
    session("")
    live.setData((p) => p && { ...p, user: undefined, picks: [] })
    live.reload()
    close()
  }
  return (
    <>
      <header>
        <nav className="wrap">
          <button
            className="brand"
            onClick={() => {
              select("Commentary")
              window.scrollTo(0, 0)
            }}
          >
            <img src="/ball.svg" alt="" />
            Krikbuzz<em>LIVE</em>
          </button>
          <button
            className={"navitem " + (tab !== "Leaderboard" ? "chosen" : "")}
            onClick={() => {
              select("Commentary")
              window.scrollTo(0, 0)
            }}
          >
            <Activity size={17} />
            Match centre
          </button>
          <button
            className={"navitem " + (tab === "Leaderboard" ? "chosen" : "")}
            onClick={() => jump("Leaderboard")}
          >
            <Trophy size={16} />
            Leaderboard
          </button>
          <div className="spacer" />
          <button disabled={!d} className="ask" onClick={() => set("ask")}>
            <Sparkles size={17} />
            <span>
              Ask<span className="desktop"> the match</span>
            </span>
          </button>
          <button
            disabled={!d}
            className="bell icon"
            aria-label="Wicket alerts"
            onClick={() => set("alerts")}
          >
            <Bell size={20} />
          </button>
          <button
            className="sign"
            onClick={() => (d?.user ? set("account") : login())}
          >
            <UserRound size={16} />
            <span>{d?.user?.name || "Sign in"}</span>
          </button>
        </nav>
      </header>
      <main className="wrap">
        <h1 className="sr-only">Krikbuzz Live · India vs Australia</h1>
        {!d ? (
          <section className="panel loading" role="status">
            <Radio /> {live.error || "Joining the live match…"}
            {live.error && (
              <button className="switch" onClick={live.reload}>
                Retry
              </button>
            )}
          </section>
        ) : (
          <>
            {status !== "Live" && (
              <div className="offline" role="status">
                <WifiOff size={16} />
                {status} · Showing the last saved score{" "}
                <button onClick={live.reload}>Retry</button>
              </div>
            )}
            <Hero d={d} status={status} stamp={live.stamp} />
            <div className="quick">
              <button onClick={() => jump("Commentary")}>
                <Radio size={16} />
                Feed
              </button>
              <button onClick={() => jump("Scorecard")}>
                <Activity size={16} />
                Scorecard
              </button>
              <button onClick={() => jump("Leaderboard")}>
                <Trophy size={16} />
                Ranks
              </button>
              <button
                onClick={() =>
                  document.getElementById("chat")?.scrollIntoView()
                }
              >
                <MessageCircle size={16} />
                Chat
              </button>
            </div>
            <div className="grid">
              <div className="panel left" id="match">
                <div className="tabs">
                  {(["Commentary", "Scorecard", "Leaderboard"] as Tab[]).map(
                    (t) => (
                      <button
                        key={t}
                        aria-pressed={t === tab}
                        className={t === tab ? "selected" : ""}
                        onClick={() => select(t)}
                      >
                        {t}
                      </button>
                    ),
                  )}
                </div>
                {tab === "Commentary" ? (
                  <Feed d={d} />
                ) : tab === "Scorecard" ? (
                  <Card d={d} />
                ) : (
                  <Leaders d={d} />
                )}
              </div>
              <aside>
                <Predictions d={d} live={live} login={login} />
                <Chat d={d} login={login} online={status === "Live"} />
              </aside>
            </div>
            <footer>
              Krikbuzz Live · Simulated T20{" "}
              <span>
                {d.provider === "Offline"
                  ? "AI temporarily unavailable"
                  : d.provider + " commentary"}
              </span>
            </footer>
          </>
        )}
      </main>
      {(modal === "login" || modal === "signup") && (
        <Auth mode={modal} set={set} live={live} />
      )}
      {d && modal === "ask" && <Ask d={d} close={close} />}
      {d && modal === "alerts" && <Alerts d={d} close={close} />}
      {modal === "account" && (
        <Modal title={d?.user?.name || "Account"} close={close}>
          <p className="hint">Signed in as {d?.user?.role}</p>
          <button className="primary" onClick={logout}>
            <LogOut size={16} />
            Sign out
          </button>
        </Modal>
      )}
    </>
  )
}
createRoot(document.getElementById("root")!).render(<App />)
if ("serviceWorker" in navigator && import.meta.env.PROD)
  navigator.serviceWorker
    .register("/sw.js")
    .catch(() => console.warn("Offline support unavailable"))
