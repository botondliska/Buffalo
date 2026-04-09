import { useState } from 'react'

type RouletteBetType = 'straight' | 'color' | 'parity' | 'range' | 'dozen' | 'column'

type RouletteOutcome = {
  number: number
  color: 'red' | 'black' | 'green'
  won: boolean
  bet_amount: number
  bet_type: RouletteBetType
  bet_value: string | number
  payout_ratio: number
  payout: number
  new_balance: number
}

const RED_NUMBERS = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36])
const BOARD_ROWS = Array.from({ length: 12 }, (_, index) => {
  const base = index * 3
  return [base + 1, base + 2, base + 3]
})

export default function Roulette({
  totalMoney,
  setTotalMoney,
  syncMoney,
  getHeaders,
  onClose,
}: {
  totalMoney: number
  setTotalMoney: (val: number) => void
  syncMoney: () => Promise<boolean>
  getHeaders: () => Record<string, string>
  onClose: () => void
}) {
  const [betPercent, setBetPercent] = useState(1)
  const [betType, setBetType] = useState<RouletteBetType>('color')
  const [betValue, setBetValue] = useState('red')
  const [rouletteBusy, setRouletteBusy] = useState(false)
  const [rouletteError, setRouletteError] = useState('')
  const [rouletteResult, setRouletteResult] = useState<RouletteOutcome | null>(null)

  const actualBetAmount = Math.floor(totalMoney * (betPercent / 100))

  function selectBet(type: RouletteBetType, value: string) {
    setBetType(type)
    setBetValue(value)
    setRouletteError('')
  }

  function isSelected(type: RouletteBetType, value: string) {
    return betType === type && betValue === value
  }

  async function handleSpinRoulette() {
    setRouletteError('')

    if (actualBetAmount <= 0) {
      setRouletteError('Bet amount must be greater than zero')
      return
    }

    if (actualBetAmount > totalMoney) {
      setRouletteError('You do not have enough money for this bet')
      return
    }

    setRouletteBusy(true)

    const moneySynced = await syncMoney()
    if (!moneySynced) {
      setRouletteBusy(false)
      setRouletteError('Could not sync collected money. Try again in a moment.')
      return
    }

    try {
      const res = await fetch('https://buffalobn.hu/api/user/roulette/spin', {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify({
          bet_amount: actualBetAmount,
          bet_type: betType,
          bet_value: betValue,
        }),
      })

      const data = await res.json()

      if (!res.ok) {
        throw new Error(data.message || 'Roulette spin failed')
      }

      setRouletteResult(data)
      setTotalMoney(data.new_balance)
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Roulette spin failed'
      setRouletteError(message)
    } finally {
      setRouletteBusy(false)
    }
  }

  return (
    <div className="roulette-overlay" onClick={onClose}>
      <div className="roulette-panel" onClick={e => e.stopPropagation()}>
        <label className="roulette-label" style={{ margin: 0 }}>Bet amount: {betPercent}% (฿{new Intl.NumberFormat('en-US').format(actualBetAmount)})</label>
        <div style={{ padding: 'clamp(4px, 1vh, 15px) 0', flexShrink: 0 }}>
          <input
            type="range"
            min="1"
            step="1"
            max="100"
            value={betPercent}
            onChange={e => setBetPercent(Number(e.target.value))}
            className="western-slider"
          />
        </div>

        <div className="roulette-board">
          <button
            type="button"
            className={`roulette-cell zero-cell ${isSelected('straight', '0') ? 'selected' : ''}`}
            onClick={() => selectBet('straight', '0')}
          >
            0
          </button>

          <div className="number-grid">
            {BOARD_ROWS.map((row, rowIndex) => (
              <div className="number-row" key={`row-${rowIndex}`}>
                {row.map(number => (
                  <button
                    type="button"
                    key={number}
                    className={`roulette-cell number-cell ${RED_NUMBERS.has(number) ? 'red' : 'black'} ${isSelected('straight', String(number)) ? 'selected' : ''}`}
                    onClick={() => selectBet('straight', String(number))}
                  >
                    {number}
                  </button>
                ))}
              </div>
            ))}

            <div className="column-row">
              <button
                type="button"
                className={`roulette-cell outside-cell ${isSelected('column', '1') ? 'selected' : ''}`}
                onClick={() => selectBet('column', '1')}
              >
                1st 12
              </button>
              <button
                type="button"
                className={`roulette-cell outside-cell ${isSelected('column', '2') ? 'selected' : ''}`}
                onClick={() => selectBet('column', '2')}
              >
                2nd 12
              </button>
              <button
                type="button"
                className={`roulette-cell outside-cell ${isSelected('column', '3') ? 'selected' : ''}`}
                onClick={() => selectBet('column', '3')}
              >
                3rd 12
              </button>
            </div>
          </div>
        </div>

        <div className="outside-bets-row">
          <button type="button" className={`roulette-cell outside-cell ${isSelected('range', 'low') ? 'selected' : ''}`} onClick={() => selectBet('range', 'low')}>1 to 18</button>
          <button type="button" className={`roulette-cell outside-cell ${isSelected('parity', 'even') ? 'selected' : ''}`} onClick={() => selectBet('parity', 'even')}>Even</button>
          <button type="button" className={`roulette-cell outside-cell red ${isSelected('color', 'red') ? 'selected' : ''}`} onClick={() => selectBet('color', 'red')}>Red</button>
          <button type="button" className={`roulette-cell outside-cell black ${isSelected('color', 'black') ? 'selected' : ''}`} onClick={() => selectBet('color', 'black')}>Black</button>
          <button type="button" className={`roulette-cell outside-cell ${isSelected('parity', 'odd') ? 'selected' : ''}`} onClick={() => selectBet('parity', 'odd')}>Odd</button>
          <button type="button" className={`roulette-cell outside-cell ${isSelected('range', 'high') ? 'selected' : ''}`} onClick={() => selectBet('range', 'high')}>19 to 36</button>
        </div>

        <p className="selected-bet">Selected bet: {betType} - {betValue}</p>

        {rouletteError && <p className="roulette-error">{rouletteError}</p>}

        {rouletteResult && (
          <div className="roulette-result">
            <p>Spin: <strong>{rouletteResult.number}</strong> ({rouletteResult.color})</p>
            <p>{rouletteResult.won ? 'You won!' : 'You lost this round.'}</p>
            <p>Payout: ${new Intl.NumberFormat('en-US').format(rouletteResult.payout)}</p>
          </div>
        )}

        <div className="roulette-actions">
          <button type="button" className="roulette-spin-btn" disabled={rouletteBusy} onClick={handleSpinRoulette}>
            {rouletteBusy ? 'Spinning...' : 'Spin'}
          </button>
          <button type="button" className="close-btn" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  )
}