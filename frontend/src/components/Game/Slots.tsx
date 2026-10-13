import { useState } from 'react'
import { apiPost, errorMessage } from '../../lib/api'
import { money, useWager, type MinigameProps } from './minigame'
import WagerSlider from './WagerSlider'

type SlotsOutcome = {
  symbols: string[]
  won: boolean
  payout: number
  new_balance: number
}

const SYMBOL_ICONS: Record<string, string> = { '7': '7', BAR: 'BAR', BELL: '🔔', STAR: '⭐', CHERRY: '🍒', LEMON: '🍋' }
const ICONS = Object.values(SYMBOL_ICONS)
const STRIP_LENGTH = 20
const SPIN_MS = 3000
const PAYTABLE = [
  '777 = 100:1',
  'BAR BAR BAR = 40:1',
  'BELL BELL BELL = 25:1',
  'STAR STAR STAR = 15:1',
  'CHERRY CHERRY CHERRY = 10:1',
  'LEMON LEMON LEMON = 6:1',
  'Any two 7 = 5:1',
  'Any pair = 2:1',
  'Any cherry = 1:1',
]

const randomIcon = () => ICONS[Math.floor(Math.random() * ICONS.length)]

export default function Slots({ totalMoney, setTotalMoney, syncProgress, onClose }: MinigameProps) {
  const wager = useWager({ totalMoney, syncProgress })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState<SlotsOutcome | null>(null)
  const [rolling, setRolling] = useState(false)
  const [reelStrips, setReelStrips] = useState([['7'], ['7'], ['7']])

  async function spin() {
    setBusy(true)
    setError('')
    setResult(null)

    try {
      await wager.ensurePlaceable()
      const data = await apiPost<SlotsOutcome>('/user/slots/spin', { bet_amount: wager.amount })
      const icons = data.symbols.map(symbol => SYMBOL_ICONS[symbol] ?? symbol)

      setReelStrips(icons.map(icon => [icon, ...Array.from({ length: STRIP_LENGTH - 1 }, randomIcon)]))
      setRolling(false)
      requestAnimationFrame(() => requestAnimationFrame(() => {
        setRolling(true)
        setTimeout(() => {
          setResult({ ...data, symbols: icons })
          setTotalMoney(data.new_balance)
          setReelStrips(icons.map(icon => [icon]))
          setRolling(false)
          setBusy(false)
        }, SPIN_MS)
      }))
    } catch (err) {
      setError(errorMessage(err))
      setBusy(false)
    }
  }

  return (
    <div className="minigame-overlay" onClick={onClose}>
      <div className="slots-panel" onClick={e => e.stopPropagation()}>
        <h2>777 Slot Machine</h2>
        <WagerSlider wager={wager} />

        <div className="slots-reels">
          {reelStrips.map((strip, reel) => (
            <div className="slot-reel" key={reel}>
              <div className={`slot-reel-strip ${rolling ? 'rolling' : ''}`} style={{ transform: `translateY(${100 / strip.length - 100}%)` }}>
                {strip.map((icon, index) => <div className="slot-symbol" key={index}>{icon}</div>)}
              </div>
            </div>
          ))}
        </div>

        <div className="slots-paytable">
          <p><strong>Paytable</strong></p>
          {PAYTABLE.map(line => <p key={line}>{line}</p>)}
        </div>

        {error && <p className="roulette-error">{error}</p>}

        {result && (
          <div className="roulette-result">
            <p>{result.won ? 'Winner!' : 'No win this spin.'}</p>
            <p>Result: <strong>{result.symbols.join(' | ')}</strong></p>
            <p>Payout: {money(result.payout)}</p>
          </div>
        )}

        <div className="roulette-actions">
          <button type="button" className="roulette-spin-btn" disabled={busy} onClick={spin}>
            {busy ? 'Spinning...' : 'Spin Slots'}
          </button>
          <button type="button" className="close-btn" onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  )
}
