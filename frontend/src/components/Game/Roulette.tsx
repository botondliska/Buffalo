import { useState } from 'react'
import { apiPost, errorMessage } from '../../lib/api'
import { money, useWager, type MinigameProps } from './minigame'
import WagerSlider from './WagerSlider'

type BetType = 'straight' | 'color' | 'parity' | 'range' | 'dozen' | 'column'

type RouletteOutcome = {
  number: number
  color: 'red' | 'black' | 'green'
  won: boolean
  payout: number
  new_balance: number
}

const RED_NUMBERS = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36])
const BOARD_ROWS = Array.from({ length: 12 }, (_, row) => [1, 2, 3].map(column => row * 3 + column))
const COLUMN_BETS = [['1', '1st column'], ['2', '2nd column'], ['3', '3rd column']]
const OUTSIDE_BETS: [BetType, string, string, string?][] = [
  ['range', 'low', '1 to 18'],
  ['parity', 'even', 'Even'],
  ['color', 'red', 'Red', 'red'],
  ['color', 'black', 'Black', 'black'],
  ['parity', 'odd', 'Odd'],
  ['range', 'high', '19 to 36'],
]

export default function Roulette({ totalMoney, setTotalMoney, syncProgress, onClose }: MinigameProps) {
  const wager = useWager({ totalMoney, syncProgress })
  const [bet, setBet] = useState<[BetType, string]>(['color', 'red'])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState<RouletteOutcome | null>(null)

  async function spin() {
    setBusy(true)
    setError('')

    try {
      await wager.ensurePlaceable()
      const data = await apiPost<RouletteOutcome>('/user/roulette/spin', { bet_amount: wager.amount, bet_type: bet[0], bet_value: bet[1] })
      setResult(data)
      setTotalMoney(data.new_balance)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  const cell = (type: BetType, value: string, label: string, className: string) => (
    <button
      type="button"
      key={`${type}-${value}`}
      className={`roulette-cell ${className} ${bet[0] === type && bet[1] === value ? 'selected' : ''}`}
      onClick={() => setBet([type, value])}
    >
      {label}
    </button>
  )

  return (
    <div className="minigame-overlay" onClick={onClose}>
      <div className="roulette-panel" onClick={e => e.stopPropagation()}>
        <WagerSlider wager={wager} />

        <div className="roulette-board">
          {cell('straight', '0', '0', 'zero-cell')}
          <div className="number-grid">
            {BOARD_ROWS.map(row => (
              <div className="number-row" key={row[0]}>
                {row.map(n => cell('straight', String(n), String(n), `number-cell ${RED_NUMBERS.has(n) ? 'red' : 'black'}`))}
              </div>
            ))}
            <div className="column-row">
              {COLUMN_BETS.map(([value, label]) => cell('column', value, label, 'outside-cell'))}
            </div>
          </div>
        </div>

        <div className="outside-bets-row">
          {OUTSIDE_BETS.map(([type, value, label, color = '']) => cell(type, value, label, `outside-cell ${color}`))}
        </div>

        <p className="selected-bet">Selected bet: {bet[0]} - {bet[1]}</p>
        {error && <p className="roulette-error">{error}</p>}

        {result && (
          <div className="roulette-result">
            <p>Spin: <strong>{result.number}</strong> ({result.color})</p>
            <p>{result.won ? 'You won!' : 'You lost this round.'}</p>
            <p>Payout: {money(result.payout)}</p>
          </div>
        )}

        <div className="roulette-actions">
          <button type="button" className="roulette-spin-btn" disabled={busy} onClick={spin}>
            {busy ? 'Spinning...' : 'Spin'}
          </button>
          <button type="button" className="close-btn" onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  )
}
