import { useState } from 'react'

type SlotsOutcome = {
  symbols: string[]
  won: boolean
  win_type: string
  bet_amount: number
  payout_ratio: number
  payout: number
  new_balance: number
}

export default function Slots({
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
  const [slotsBetAmount, setSlotsBetAmount] = useState(1000)
  const [slotsBusy, setSlotsBusy] = useState(false)
  const [slotsError, setSlotsError] = useState('')
  const [slotsResult, setSlotsResult] = useState<SlotsOutcome | null>(null)
  
  const [slotsRolling, setSlotsRolling] = useState(false)
  const [reelStrips, setReelStrips] = useState<string[][]>([['7'], ['7'], ['7']])

  async function handleSpinSlots() {
    setSlotsError('')

    if (slotsBetAmount <= 0) {
      setSlotsError('Bet amount must be greater than zero')
      return
    }

    if (slotsBetAmount > totalMoney) {
      setSlotsError('You do not have enough money for this bet')
      return
    }

    setSlotsBusy(true)
    setSlotsResult(null)
    setSlotsError('')

    const moneySynced = await syncMoney()
    if (!moneySynced) {
      setSlotsBusy(false)
      setSlotsError('Could not sync collected money. Try again in a moment.')
      return
    }

    try {
      const res = await fetch('https://buffalobn.hu/api/user/slots/spin', {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify({
          bet_amount: slotsBetAmount,
        }),
      })

      const data = await res.json()

      if (!res.ok) {
        throw new Error(data.message || 'Slots spin failed')
      }

      const SYMBOLS = ['7', 'BAR', '🔔', '⭐', '🍒', '🍋']
      const symbolMap: Record<string, string> = {
        '7': '7',
        'BAR': 'BAR',
        'BELL': '🔔',
        'STAR': '⭐',
        'CHERRY': '🍒',
        'LEMON': '🍋'
      }

      // Map backend strings to our emojis for display
      const mappedSymbols = data.symbols.map((sym: string) => symbolMap[sym] || sym)

      const newStrips = mappedSymbols.map((targetSym: string) => {
        const strip = [targetSym]
        for (let i = 1; i < 20; i++) {
          strip.push(SYMBOLS[Math.floor(Math.random() * SYMBOLS.length)])
        }
        return strip
      })

      setReelStrips(newStrips)
      setSlotsRolling(false)

      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          setSlotsRolling(true)

          setTimeout(() => {
            // Store the mapped symbols back into the result object so it shows correctly in the text summary
            const finalResult = { ...data, symbols: mappedSymbols }
            setSlotsResult(finalResult)
            setTotalMoney(data.new_balance)
            setSlotsBusy(false)
            setReelStrips(mappedSymbols.map((s: string) => [s]))
            setSlotsRolling(false)
          }, 3000)
        })
      })
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Slots spin failed'
      setSlotsError(message)
      setSlotsBusy(false)
    }
  }

  return (
    <div className="roulette-overlay" onClick={onClose}>
      <div className="slots-panel" onClick={e => e.stopPropagation()}>
        <h2>777 Slot Machine</h2>

        <label className="roulette-label">Bet amount: {slotsBetAmount}</label>
        <div style={{ padding: '15px 0' }}>
          <input
            type="range"
            min="1000"
            step="1000"
            max={Math.max(1000, totalMoney)}
            value={slotsBetAmount || 1000}
            onChange={e => setSlotsBetAmount(Number(e.target.value))}
            className="western-slider"
          />
        </div>

        <div className="slots-reels">
          {reelStrips.map((strip, index) => {
            const offset = (100 / strip.length) - 100
            return (
              <div className="slot-reel" key={`reel-${index}`}>
                <div
                  className={`slot-reel-strip ${slotsRolling ? 'rolling' : ''}`}
                  style={{
                    transform: `translateY(${offset}%)`
                  }}
                >
                  {strip.map((symbol, symIndex) => (
                    <div className="slot-symbol" key={`sym-${index}-${symIndex}`}>
                      {symbol}
                    </div>
                  ))}
                </div>
              </div>
            )
          })}
        </div>

        <div className="slots-paytable">
          <p><strong>Paytable</strong></p>
          <p>777 = 100:1</p>
          <p>BAR BAR BAR = 40:1</p>
          <p>BELL BELL BELL = 25:1</p>
          <p>STAR STAR STAR = 15:1</p>
          <p>CHERRY CHERRY CHERRY = 10:1</p>
          <p>LEMON LEMON LEMON = 6:1</p>
          <p>Any two 7 = 5:1</p>
          <p>Any pair = 2:1</p>
          <p>Any cherry = 1:1</p>
        </div>

        {slotsError && <p className="roulette-error">{slotsError}</p>}

        {slotsResult && (
          <div className="roulette-result">
            <p>{slotsResult.won ? 'Winner!' : 'No win this spin.'}</p>
            <p>Result: <strong>{slotsResult.symbols.join(' | ')}</strong></p>
            <p>Payout: ${new Intl.NumberFormat('en-US').format(slotsResult.payout)}</p>
          </div>
        )}

        <div className="roulette-actions">
          <button type="button" className="roulette-spin-btn" disabled={slotsBusy} onClick={handleSpinSlots}>
            {slotsBusy ? 'Spinning...' : 'Spin Slots'}
          </button>
          <button type="button" className="close-btn" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  )
}