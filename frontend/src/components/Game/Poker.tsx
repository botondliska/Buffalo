import { useCallback, useEffect, useState } from 'react'
import { ApiError, apiGet, apiPost, errorMessage } from '../../lib/api'
import { money, type MinigameProps } from './minigame'
import PlayingCard, { type Card } from './PlayingCard'
import './Poker.scss'

type LobbyTable = {
  code: string
  name: string
  small_blind: number
  big_blind: number
  min_buy_in: number
  max_buy_in: number
  players: number
  max_seats: number
}

type LobbyResponse = {
  tables: LobbyTable[]
  my_table: string | null
  small_blinds: number[]
  buy_in_range: { min_bb: number; max_bb: number }
  balance: number
}

type SeatView = {
  seat: number
  username: string
  avatar_url: string | null
  stack: number
  is_you: boolean
  sitting_out: boolean
  in_hand: boolean
  folded: boolean
  all_in: boolean
  bet: number
  cards: (Card | null)[]
  shown_hand: string | null
}

type TableView = {
  table: {
    code: string
    name: string
    is_private: boolean
    small_blind: number
    big_blind: number
    max_seats: number
    min_buy_in: number
    max_buy_in: number
  }
  hand: {
    number: number
    stage: 'waiting' | 'preflop' | 'flop' | 'turn' | 'river' | 'showdown'
    board: Card[]
    pot: number
    current_bet: number
    dealer: number | null
    small_blind: number | null
    big_blind: number | null
    turn: number | null
    turn_ends_in: number | null
    turn_seconds: number
    next_hand_in: number | null
    results: { amount: number; winners: number[]; hand: string | null }[] | null
    log: string[]
  }
  seats: (SeatView | null)[]
  you: {
    seat: number
    stack: number
    sitting_out: boolean
    your_turn: boolean
    to_call: number
    can_check: boolean
    can_raise: boolean
    min_raise_to: number
    max_raise_to: number
    max_stack: number
    can_rebuy: boolean
  } | null
  balance: number
}

const POLL_MS = 1000

const SEAT_POSITIONS = [
  { left: 50, top: 88 },
  { left: 9, top: 70 },
  { left: 9, top: 26 },
  { left: 50, top: 8 },
  { left: 91, top: 26 },
  { left: 91, top: 70 },
]

export default function Poker({ totalMoney, setTotalMoney, syncProgress, onClose }: MinigameProps) {
  const [lobby, setLobby] = useState<LobbyResponse | null>(null)
  const [tableCode, setTableCode] = useState<string | null>(null)
  const [view, setView] = useState<TableView | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const loadLobby = useCallback(async () => {
    try {
      const data = await apiGet<LobbyResponse>('/user/poker/tables')
      setLobby(data)
      setTotalMoney(data.balance)
      if (data.my_table) setTableCode(data.my_table)
    } catch (err) {
      setError(errorMessage(err))
    }
  }, [setTotalMoney])

  useEffect(() => {
    void loadLobby()
  }, [loadLobby])

  const applyView = useCallback((data: TableView) => {
    setView(data)
    setTotalMoney(data.balance)
  }, [setTotalMoney])

  useEffect(() => {
    if (!tableCode) return

    let cancelled = false
    let inFlight = false

    async function poll() {
      if (inFlight) return
      inFlight = true
      try {
        const data = await apiGet<TableView>(`/user/poker/tables/${tableCode}`)
        if (!cancelled) applyView(data)
      } catch (err) {
        if (cancelled) return
        if (err instanceof ApiError && err.status === 404) {
          setTableCode(null)
          setView(null)
          setError('That table has closed.')
          void loadLobby()
        }
      } finally {
        inFlight = false
      }
    }

    void poll()
    const interval = setInterval(() => void poll(), POLL_MS)
    return () => {
      cancelled = true
      clearInterval(interval)
    }
  }, [tableCode, applyView, loadLobby])

  async function run<T>(request: () => Promise<T>, onDone: (data: T) => void) {
    setBusy(true)
    setError('')
    try {
      onDone(await request())
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  async function withSyncedMoney(request: () => Promise<void>) {
    if (!(await syncProgress())) {
      setError('Could not sync collected money. Try again in a moment.')
      return
    }
    await request()
  }

  function openTable(code: string) {
    setError('')
    setView(null)
    setTableCode(code.trim().toUpperCase())
  }

  function leaveTable() {
    if (!tableCode) return
    const seated = view?.you != null

    if (!seated) {
      setTableCode(null)
      setView(null)
      void loadLobby()
      return
    }

    if (!confirm('Leave the table? Your chips go back to your balance (folding any hand in progress).')) return

    void run(() => apiPost<LobbyResponse>(`/user/poker/tables/${tableCode}/leave`), data => {
      setTableCode(null)
      setView(null)
      setLobby(data)
      setTotalMoney(data.balance)
    })
  }

  function close() {
    if (view?.you) {
      if (!confirm('Closing the game leaves the table and cashes out your chips. Continue?')) return
      void apiPost(`/user/poker/tables/${tableCode}/leave`).then(() => onClose(), () => onClose())
      return
    }
    onClose()
  }

  return (
    <div className="minigame-overlay" onClick={close}>
      <div className="poker-panel" onClick={e => e.stopPropagation()}>
        {tableCode ? (
          view ? (
            <PokerTable
              view={view}
              busy={busy}
              totalMoney={totalMoney}
              onAction={(action, amount) =>
                void run(() => apiPost<TableView>(`/user/poker/tables/${tableCode}/action`, { action, amount }), applyView)
              }
              onSitDown={buyIn =>
                void run(() => withSyncedMoney(() =>
                  apiPost<TableView>(`/user/poker/tables/${tableCode}/join`, { buy_in: buyIn }).then(applyView),
                ), () => {})
              }
              onRebuy={amount =>
                void run(() => withSyncedMoney(() =>
                  apiPost<TableView>(`/user/poker/tables/${tableCode}/rebuy`, { amount }).then(applyView),
                ), () => {})
              }
              onSitIn={() => void run(() => apiPost<TableView>(`/user/poker/tables/${tableCode}/sit-in`), applyView)}
              onLeave={leaveTable}
            />
          ) : (
            <p className="poker-muted">Pulling up a chair…</p>
          )
        ) : (
          <PokerLobby
            lobby={lobby}
            busy={busy}
            totalMoney={totalMoney}
            onOpen={openTable}
            onRefresh={() => void loadLobby()}
            onCreate={form =>
              void run(() => withSyncedMoney(() =>
                apiPost<TableView>('/user/poker/tables', form).then(data => {
                  applyView(data)
                  setTableCode(data.table.code)
                }),
              ), () => {})
            }
          />
        )}

        {error && <p className="roulette-error">{error}</p>}

        <div className="roulette-actions">
          {tableCode && (
            <button type="button" className="close-btn" onClick={leaveTable} disabled={busy}>
              {view?.you ? 'Leave table' : 'Back to lobby'}
            </button>
          )}
          <button type="button" className="close-btn" onClick={close}>Close</button>
        </div>
      </div>
    </div>
  )
}

type CreateForm = { name: string; small_blind: number; is_private: boolean; buy_in: number }

function PokerLobby({
  lobby,
  busy,
  totalMoney,
  onOpen,
  onRefresh,
  onCreate,
}: {
  lobby: LobbyResponse | null
  busy: boolean
  totalMoney: number
  onOpen: (code: string) => void
  onRefresh: () => void
  onCreate: (form: CreateForm) => void
}) {
  const [code, setCode] = useState('')
  const [creating, setCreating] = useState(false)
  const [form, setForm] = useState<CreateForm>({ name: '', small_blind: 5, is_private: false, buy_in: 500 })

  useEffect(() => {
    const interval = setInterval(onRefresh, 5000)
    return () => clearInterval(interval)
  }, [onRefresh])

  if (!lobby) return <p className="poker-muted">Shuffling the deck…</p>

  const bigBlind = form.small_blind * 2
  const minBuyIn = bigBlind * lobby.buy_in_range.min_bb
  const maxBuyIn = Math.min(bigBlind * lobby.buy_in_range.max_bb, totalMoney)
  const buyIn = Math.min(Math.max(form.buy_in, minBuyIn), Math.max(maxBuyIn, minBuyIn))

  return (
    <div className="poker-lobby">
      <h2>Texas Hold'em</h2>

      <form
        className="poker-code-form"
        onSubmit={e => {
          e.preventDefault()
          if (code.trim()) onOpen(code)
        }}
      >
        <input
          className="roulette-input"
          value={code}
          maxLength={8}
          placeholder="Table code"
          onChange={e => setCode(e.target.value.toUpperCase())}
        />
        <button type="submit" className="roulette-spin-btn" disabled={!code.trim()}>Join by code</button>
      </form>

      <div className="poker-table-list">
        {lobby.tables.length === 0 && <p className="poker-muted">No open tables yet. Start one!</p>}
        {lobby.tables.map(table => (
          <button type="button" key={table.code} className="poker-table-row" onClick={() => onOpen(table.code)}>
            <span className="poker-table-name">{table.name}</span>
            <span>Blinds {money(table.small_blind)}/{money(table.big_blind)}</span>
            <span>{table.players}/{table.max_seats} players</span>
          </button>
        ))}
      </div>

      {creating ? (
        <div className="poker-create">
          <label className="roulette-label">
            Table name
            <input
              className="roulette-input"
              value={form.name}
              maxLength={40}
              placeholder="My table"
              onChange={e => setForm({ ...form, name: e.target.value })}
            />
          </label>
          <label className="roulette-label">
            Blinds
            <select
              className="roulette-input"
              value={form.small_blind}
              onChange={e => setForm({ ...form, small_blind: Number(e.target.value) })}
            >
              {lobby.small_blinds.map(sb => (
                <option key={sb} value={sb}>{money(sb)} / {money(sb * 2)}</option>
              ))}
            </select>
          </label>
          <label className="roulette-label poker-checkbox">
            <input
              type="checkbox"
              checked={form.is_private}
              onChange={e => setForm({ ...form, is_private: e.target.checked })}
            />
            Private (join by code only)
          </label>
          {maxBuyIn < minBuyIn ? (
            <p className="roulette-error">You need at least {money(minBuyIn)} for these blinds.</p>
          ) : (
            <BuyInSlider min={minBuyIn} max={maxBuyIn} value={buyIn} step={bigBlind} onChange={value => setForm({ ...form, buy_in: value })} />
          )}
          <div className="roulette-actions">
            <button
              type="button"
              className="roulette-spin-btn"
              disabled={busy || maxBuyIn < minBuyIn}
              onClick={() => onCreate({ ...form, buy_in: buyIn })}
            >
              Open table
            </button>
            <button type="button" className="close-btn" onClick={() => setCreating(false)}>Cancel</button>
          </div>
        </div>
      ) : (
        <button type="button" className="roulette-spin-btn poker-wide-btn" onClick={() => setCreating(true)}>
          Create a table
        </button>
      )}
    </div>
  )
}

function BuyInSlider({ min, max, value, step, onChange }: { min: number; max: number; value: number; step: number; onChange: (value: number) => void }) {
  return (
    <label className="roulette-label">
      Buy-in: {money(value)}
      <input
        className="western-slider"
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={e => onChange(Number(e.target.value))}
      />
    </label>
  )
}

function PokerTable({
  view,
  busy,
  totalMoney,
  onAction,
  onSitDown,
  onRebuy,
  onSitIn,
  onLeave,
}: {
  view: TableView
  busy: boolean
  totalMoney: number
  onAction: (action: string, amount?: number) => void
  onSitDown: (buyIn: number) => void
  onRebuy: (amount: number) => void
  onSitIn: () => void
  onLeave: () => void
}) {
  const { table, hand, seats, you } = view
  const mySeat = you?.seat ?? 0
  const freeSeats = seats.filter(seat => seat === null).length
  const inHand = ['preflop', 'flop', 'turn', 'river'].includes(hand.stage)

  const nameOf = (seatNo: number) => seats[seatNo]?.username ?? 'A player who left'

  return (
    <div className="poker-table-view">
      <div className="poker-table-header">
        <span className="poker-table-name">{table.name}</span>
        <span>Code <strong className="poker-code">{table.code}</strong></span>
        <span>Blinds {money(table.small_blind)}/{money(table.big_blind)}</span>
      </div>

      <div className="poker-felt">
        <div className="poker-board">
          <div className="poker-pot">{inHand && hand.pot > 0 ? `Pot ${money(hand.pot)}` : ''}</div>
          <div className="poker-board-cards">
            {hand.board.map((card, index) => (
              <PlayingCard key={`${card.suit}-${card.value}-${index}`} card={card} className="poker-card" />
            ))}
          </div>
          <div className="poker-status">
            {inHand ? null : hand.results ? (
              hand.results.map((pot, index) => (
                <div key={index}>
                  {pot.winners.map(nameOf).join(' & ')} {pot.winners.length > 1 ? 'split' : 'wins'} {money(pot.amount)}
                  {pot.hand ? ` with ${pot.hand}` : ''}
                </div>
              ))
            ) : (
              <div className="poker-muted">
                {seats.filter(Boolean).length < 2 ? 'Waiting for players… share the code!' : 'Next hand starting…'}
              </div>
            )}
          </div>
        </div>

        {seats.map((seat, seatNo) => {
          const position = SEAT_POSITIONS[(seatNo - mySeat + table.max_seats) % table.max_seats]
          return (
            <div
              key={seatNo}
              className="poker-seat-anchor"
              style={{ left: `${position.left}%`, top: `${position.top}%` }}
            >
              {seat ? (
                <SeatBox
                  seat={seat}
                  isTurn={hand.turn === seatNo}
                  turnEndsIn={hand.turn === seatNo ? hand.turn_ends_in : null}
                  turnSeconds={hand.turn_seconds}
                  handKey={`${hand.number}-${hand.stage}-${hand.turn}`}
                  isDealer={hand.dealer === seatNo}
                  isWinner={!inHand && !!hand.results?.some(pot => pot.winners.includes(seatNo))}
                />
              ) : (
                <div className="poker-seat empty">Empty</div>
              )}
            </div>
          )
        })}

        {seats.map((seat, seatNo) => {
          if (!seat || seat.bet <= 0) return null
          const position = SEAT_POSITIONS[(seatNo - mySeat + table.max_seats) % table.max_seats]
          return (
            <div
              key={`bet-${seatNo}`}
              className="poker-bet"
              style={{ left: `${position.left + (50 - position.left) * 0.42}%`, top: `${position.top + (50 - position.top) * 0.42}%` }}
            >
              {money(seat.bet)}
            </div>
          )
        })}
      </div>

      {you ? (
        <ActionBar
          key={`${hand.number}-${hand.stage}-${hand.current_bet}-${you.your_turn}`}
          you={you}
          view={view}
          busy={busy}
          totalMoney={totalMoney}
          onAction={onAction}
          onRebuy={onRebuy}
          onSitIn={onSitIn}
          onLeave={onLeave}
        />
      ) : freeSeats > 0 ? (
        <SitDownBox view={view} busy={busy} totalMoney={totalMoney} onSitDown={onSitDown} />
      ) : (
        <p className="poker-muted">This table is full. You are watching.</p>
      )}

      <div className="poker-log">
        {hand.log.slice(-4).map((line, index) => <div key={`${hand.number}-${index}-${line}`}>{line}</div>)}
      </div>
    </div>
  )
}

function SeatBox({
  seat,
  isTurn,
  turnEndsIn,
  turnSeconds,
  handKey,
  isDealer,
  isWinner,
}: {
  seat: SeatView
  isTurn: boolean
  turnEndsIn: number | null
  turnSeconds: number
  handKey: string
  isDealer: boolean
  isWinner: boolean
}) {
  const classes = [
    'poker-seat',
    seat.is_you && 'you',
    isTurn && 'turn',
    seat.folded && 'folded',
    isWinner && 'winner',
    seat.sitting_out && 'sitting-out',
  ].filter(Boolean).join(' ')

  return (
    <div className={classes}>
      <div className="poker-seat-cards">
        {seat.cards.map((card, index) => <PlayingCard key={index} card={card} className="poker-card small" />)}
      </div>
      <div className="poker-seat-name">
        {isDealer && <span className="poker-dealer">D</span>}
        {seat.username}
      </div>
      <div className="poker-seat-stack">
        {seat.all_in ? 'ALL-IN' : `${money(seat.stack)}`}
        {seat.sitting_out && ' · away'}
      </div>
      {seat.shown_hand && <div className="poker-seat-hand">{seat.shown_hand}</div>}
      {isTurn && turnEndsIn !== null && (
        <div className="poker-timer" key={handKey}>
          <div
            className="poker-timer-fill"
            style={{
              animationDuration: `${turnEndsIn}s`,
              ['--start' as string]: `${(turnEndsIn / turnSeconds) * 100}%`,
            }}
          />
        </div>
      )}
    </div>
  )
}

function ActionBar({
  you,
  view,
  busy,
  totalMoney,
  onAction,
  onRebuy,
  onSitIn,
  onLeave,
}: {
  you: NonNullable<TableView['you']>
  view: TableView
  busy: boolean
  totalMoney: number
  onAction: (action: string, amount?: number) => void
  onRebuy: (amount: number) => void
  onSitIn: () => void
  onLeave: () => void
}) {
  const { hand, table } = view
  const [raiseTo, setRaiseTo] = useState(you.min_raise_to)

  if (you.stack === 0 && !you.your_turn && !['preflop', 'flop', 'turn', 'river'].includes(hand.stage)) {
    const amount = Math.min(table.max_buy_in, totalMoney)
    return (
      <div className="poker-actions">
        <p>You are out of chips.</p>
        <div className="roulette-actions">
          <button type="button" className="roulette-spin-btn" disabled={busy || amount < table.big_blind} onClick={() => onRebuy(amount)}>
            Rebuy {money(amount)}
          </button>
          <button type="button" className="close-btn" onClick={onLeave}>Leave</button>
        </div>
      </div>
    )
  }

  if (you.sitting_out) {
    return (
      <div className="poker-actions">
        <p>You are sitting out.</p>
        <button type="button" className="roulette-spin-btn poker-wide-btn" disabled={busy} onClick={onSitIn}>I'm back — deal me in</button>
      </div>
    )
  }

  if (!you.your_turn) {
    const waitingOn = hand.turn !== null ? view.seats[hand.turn]?.username : null
    return (
      <div className="poker-actions">
        <p className="poker-muted">{waitingOn ? `Waiting for ${waitingOn}…` : 'Waiting for the next hand…'}</p>
      </div>
    )
  }

  const potAfterCall = hand.pot + you.to_call
  const clampRaise = (value: number) => Math.min(Math.max(value, you.min_raise_to), you.max_raise_to)
  const presets = [
    { label: 'Min', value: you.min_raise_to },
    { label: '½ Pot', value: clampRaise(hand.current_bet + Math.floor(potAfterCall / 2)) },
    { label: 'Pot', value: clampRaise(hand.current_bet + potAfterCall) },
  ]
  const raiseIsAllIn = raiseTo >= you.max_raise_to

  return (
    <div className="poker-actions your-turn">
      <div className="roulette-actions">
        <button type="button" className="close-btn" disabled={busy} onClick={() => onAction('fold')}>Fold</button>
        {you.can_check ? (
          <button type="button" className="roulette-spin-btn" disabled={busy} onClick={() => onAction('check')}>Check</button>
        ) : (
          <button type="button" className="roulette-spin-btn" disabled={busy} onClick={() => onAction(you.to_call >= you.stack ? 'all_in' : 'call')}>
            Call {money(you.to_call)}{you.to_call >= you.stack ? ' (all-in)' : ''}
          </button>
        )}
      </div>

      {you.can_raise && (
        <div className="poker-raise">
          {you.min_raise_to < you.max_raise_to && (
            <>
              <div className="poker-presets">
                {presets.map(preset => (
                  <button type="button" key={preset.label} className="poker-chip-btn" onClick={() => setRaiseTo(preset.value)}>
                    {preset.label}
                  </button>
                ))}
              </div>
              <input
                className="western-slider"
                type="range"
                min={you.min_raise_to}
                max={you.max_raise_to}
                step={table.small_blind}
                value={raiseTo}
                onChange={e => setRaiseTo(clampRaise(Number(e.target.value)))}
              />
            </>
          )}
          <button
            type="button"
            className="roulette-spin-btn poker-wide-btn"
            disabled={busy}
            onClick={() => (raiseIsAllIn ? onAction('all_in') : onAction('raise', raiseTo))}
          >
            {raiseIsAllIn
              ? `All-in ${money(you.max_raise_to)}`
              : `${hand.current_bet === 0 ? 'Bet' : 'Raise to'} ${money(raiseTo)}`}
          </button>
        </div>
      )}
    </div>
  )
}

function SitDownBox({ view, busy, totalMoney, onSitDown }: { view: TableView; busy: boolean; totalMoney: number; onSitDown: (buyIn: number) => void }) {
  const { table } = view
  const max = Math.min(table.max_buy_in, totalMoney)
  const [buyIn, setBuyIn] = useState(Math.min(table.big_blind * 50, max))
  const value = Math.min(Math.max(buyIn, table.min_buy_in), Math.max(max, table.min_buy_in))

  if (max < table.min_buy_in) {
    return <p className="roulette-error">You need at least {money(table.min_buy_in)} to sit at this table.</p>
  }

  return (
    <div className="poker-actions">
      <BuyInSlider min={table.min_buy_in} max={max} value={value} step={table.big_blind} onChange={setBuyIn} />
      <button type="button" className="roulette-spin-btn poker-wide-btn" disabled={busy} onClick={() => onSitDown(value)}>
        Take a seat
      </button>
    </div>
  )
}
