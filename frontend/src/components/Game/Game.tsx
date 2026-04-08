import { useState, useEffect, useRef, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import './Game.scss'
import Blackjack from './Blackjack'

type MoneyDropSpec = {
  id: string
  amount: number
  chance: number
  icon: string
}

const MONEY_DROPS: MoneyDropSpec[] = [
  { id: 'matu', amount: 1000, chance: 0.10, icon: '/images/matu.jpg' },
  { id: 'oliver', amount: 1000, chance: 0.10, icon: '/images/oliver.jpg' },
  { id: 'kata', amount: 1000, chance: 0.10, icon: '/images/kata.jpg' },
]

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

type SlotsOutcome = {
  symbols: string[]
  won: boolean
  win_type: string
  bet_amount: number
  payout_ratio: number
  payout: number
  new_balance: number
}

const RED_NUMBERS = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36])
const BOARD_ROWS = Array.from({ length: 12 }, (_, index) => {
  const base = index * 3
  return [base + 1, base + 2, base + 3]
})

export default function Game() {
  const [totalMoney, setTotalMoney] = useState(0)
  const [totalTaps, setTotalTaps] = useState(0)
  const [showRoulette, setShowRoulette] = useState(false)
  const [showSlots, setShowSlots] = useState(false)
  const [showBlackjack, setShowBlackjack] = useState(false)
  const [betAmount, setBetAmount] = useState(1000)
  const [betType, setBetType] = useState<RouletteBetType>('color')
  const [betValue, setBetValue] = useState('red')
  const [rouletteBusy, setRouletteBusy] = useState(false)
  const [rouletteError, setRouletteError] = useState('')
  const [rouletteResult, setRouletteResult] = useState<RouletteOutcome | null>(null)
  const [slotsBetAmount, setSlotsBetAmount] = useState(1000)
  const [slotsBusy, setSlotsBusy] = useState(false)
  const [slotsError, setSlotsError] = useState('')
  const [slotsResult, setSlotsResult] = useState<SlotsOutcome | null>(null)
  
  const [slotsRolling, setSlotsRolling] = useState(false)
  const [reelStrips, setReelStrips] = useState<string[][]>([['7'], ['7'], ['7']])

  const navigate = useNavigate()
  const viewportRef = useRef<HTMLDivElement>(null)
  const unsavedClicksRef = useRef(0)
  const unsavedMoneyRef = useRef(0)
  const rollingIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const isDraggingRef = useRef(false)

  function getHeaders(): Record<string, string> {
    const token = localStorage.getItem('token')
    return {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`,
    }
  }

  const syncClicks = useCallback(async () => {
    if (unsavedClicksRef.current <= 0) return

    const clicksToSend = unsavedClicksRef.current
    unsavedClicksRef.current = 0

    try {
      const res = await fetch('https://buffalobn.hu/api/user/click', {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify({ count: clicksToSend }),
      })
      if (!res.ok) throw new Error()
    } catch {
      console.error('Failed to sync clicks to backend')
      unsavedClicksRef.current += clicksToSend
    }
  }, [])

  const syncMoney = useCallback(async (): Promise<boolean> => {
    if (unsavedMoneyRef.current <= 0) return true

    const moneyToSend = unsavedMoneyRef.current
    unsavedMoneyRef.current = 0

    try {
      const res = await fetch('https://buffalobn.hu/api/user/money', {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify({ amount: moneyToSend }),
      })
      if (!res.ok) throw new Error()
      return true
    } catch {
      console.error('Failed to sync money to backend')
      unsavedMoneyRef.current += moneyToSend
      return false
    }
  }, [])

  useEffect(() => {
    async function fetchProgress() {
      try {
        const res = await fetch('https://buffalobn.hu/api/user/money', {
          headers: getHeaders(),
        })
        if (!res.ok) throw new Error()

        const data = await res.json()
        setTotalMoney(data.money || 0)
        setTotalTaps(data.totalTaps || 0)
      } catch {
        localStorage.removeItem('token')
        navigate('/')
      }
    }

    fetchProgress()
    const interval = setInterval(() => {
      void syncClicks()
      void syncMoney()
    }, 2000)

    return () => {
      clearInterval(interval)
      if (rollingIntervalRef.current) clearInterval(rollingIntervalRef.current)
      void syncClicks()
      void syncMoney()
    }
  }, [navigate, syncClicks, syncMoney])

  const addMoney = useCallback((amount: number) => {
    setTotalMoney(prev => prev + amount)
    unsavedMoneyRef.current += amount
  }, [])

  const spawnMoneyDrop = useCallback((drop: MoneyDropSpec) => {
    const viewport = viewportRef.current
    if (!viewport) return

    const padding = 60
    const x = padding + Math.random() * (window.innerWidth - padding * 2)
    const y = padding + Math.random() * (window.innerHeight - padding * 2)

    const dropDiv = document.createElement('div')
    dropDiv.className = 'collectible-item'
    dropDiv.style.left = `${x}px`
    dropDiv.style.top = `${y}px`
    dropDiv.setAttribute('data-amount', String(drop.amount))

    const iconImg = document.createElement('img')
    iconImg.src = drop.icon
    iconImg.alt = 'drop'
    iconImg.style.width = '64px'
    iconImg.style.height = '64px'
    iconImg.style.objectFit = 'cover'
    iconImg.style.borderRadius = '50%'
    iconImg.style.pointerEvents = 'none'
    iconImg.style.boxShadow = '0 4px 8px rgba(0,0,0,0.5)'
    dropDiv.appendChild(iconImg)

    const amountSpan = document.createElement('span')
    amountSpan.className = 'money-chip'
    amountSpan.textContent = `฿${drop.amount}`
    dropDiv.appendChild(amountSpan)

    // Collection logic for clicking or hovering
    const collect = () => {
      const currentAmount = Number(dropDiv.dataset.amount || 0)
      if (currentAmount > 0) {
        addMoney(currentAmount)
        dropDiv.dataset.amount = '0' // Prevent multiple collections
        if (dropDiv.parentNode) dropDiv.parentNode.removeChild(dropDiv)
      }
    }

    // Support both direct click/tap and hover/drag
    dropDiv.addEventListener('pointerdown', collect)
    dropDiv.addEventListener('pointerenter', () => {
      // Collect on hover, or collect if dragging over (e.buttons > 0 might be useful if we only want dragging to collect, but hovering is also fine)
      collect()
    })

    viewport.appendChild(dropDiv)

    setTimeout(() => {
      if (dropDiv.parentNode) dropDiv.parentNode.removeChild(dropDiv)
    }, 5000)
  }, [addMoney])

  const rollMoneyDrops = useCallback(() => {
    setTotalTaps(prev => prev + 1)
    unsavedClicksRef.current += 1

    MONEY_DROPS.forEach(drop => {
      if (Math.random() < drop.chance) {
        spawnMoneyDrop(drop)
      }
    })
  }, [spawnMoneyDrop])

  function handlePointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (showRoulette || showSlots) return

    const target = e.target as HTMLElement
    if (target.closest('.stats-trigger') || target.closest('.roulette-trigger') || target.closest('.roulette-panel') || target.closest('.slots-trigger') || target.closest('.slots-panel')) return

    isDraggingRef.current = true

    if (rollingIntervalRef.current) clearInterval(rollingIntervalRef.current)
    rollMoneyDrops()
    rollingIntervalRef.current = setInterval(rollMoneyDrops, 100)
  }

  function handlePointerUp() {
    isDraggingRef.current = false

    if (!rollingIntervalRef.current) return
    clearInterval(rollingIntervalRef.current)
    rollingIntervalRef.current = null
  }

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (showRoulette || showSlots) return
    if (!isDraggingRef.current) return

    const viewport = viewportRef.current
    if (!viewport) return

    const items = viewport.querySelectorAll<HTMLElement>('.collectible-item')

    items.forEach(item => {
      const rect = item.getBoundingClientRect()
      const centerX = rect.left + rect.width / 2
      const centerY = rect.top + rect.height / 2
      const distance = Math.hypot(e.clientX - centerX, e.clientY - centerY)

      if (distance > 70) return // Increased radius for easier collection

      const amount = Number(item.dataset.amount || 0)
      if (amount > 0) {
        addMoney(amount)
        item.dataset.amount = '0'
      }

      item.remove()
    })
  }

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

    if (betAmount <= 0) {
      setRouletteError('Bet amount must be greater than zero')
      return
    }

    if (betAmount > totalMoney) {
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
          bet_amount: betAmount,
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

      const SYMBOLS = ['7', 'BAR', 'BELL', 'STAR', 'CHERRY', 'LEMON']
      const newStrips = data.symbols.map((targetSym: string) => {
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
            setSlotsResult(data)
            setTotalMoney(data.new_balance)
            setSlotsBusy(false)
            setReelStrips(data.symbols.map((s: string) => [s]))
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

  const moneyLabel = new Intl.NumberFormat('en-US').format(totalMoney)

  return (
    <div
      className="game-viewport"
      ref={viewportRef}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      onPointerLeave={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onPointerMove={handlePointerMove}
    >
      <div className="game-hud">
        <div className="game-hud-left">
          <button
            type="button"
            className="roulette-trigger"
            onClick={() => {
              setShowSlots(false)
              setShowRoulette(prev => !prev)
              setRouletteError('')
            }}
          >
            Roulette
          </button>

          <button
            type="button"
            className="slots-trigger"
            onClick={() => {
              setShowRoulette(false)
                setShowBlackjack(false)
                setShowSlots(prev => !prev)
                setSlotsError('')
              }}
            >
              Slots 777
            </button>

            <button
              type="button"
              className="slots-trigger"
              onClick={() => {
                setShowRoulette(false)
                setShowSlots(false)
                setShowBlackjack(prev => !prev)
              }}
            >
              Blackjack
            </button>
          </div>

        <button type="button" className="stats-trigger money-display" aria-label="Accumulated money">
          Buffalo: ฿{moneyLabel}
        </button>
      </div>

      <div className="instruction">
        <h1>BUFFALO</h1>
        <p>Touch and drag to collect cash drops</p>
        <p className="attempts">All-time rolls: {totalTaps}</p>
      </div>

      {showRoulette && (
        <div className="roulette-overlay" onClick={() => setShowRoulette(false)}>
          <div className="roulette-panel" onClick={e => e.stopPropagation()}>

            <label className="roulette-label">Bet amount: {betAmount}</label>
            <div style={{ padding: '15px 0' }}>
              <input
                type="range"
                min="1000"
                step="1000"
                max={Math.max(1000, totalMoney)}
                value={betAmount || 1000}
                onChange={e => setBetAmount(Number(e.target.value))}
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
              <button type="button" className="close-btn" onClick={() => setShowRoulette(false)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {showSlots && (
        <div className="roulette-overlay" onClick={() => setShowSlots(false)}>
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
              <button type="button" className="close-btn" onClick={() => setShowSlots(false)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}

        {showBlackjack && (
          <Blackjack 
            totalMoney={totalMoney}
            setTotalMoney={(val: number) => {
              setTotalMoney(val)
            }}
            syncMoney={syncMoney}
            getHeaders={getHeaders}
            onClose={() => setShowBlackjack(false)}
          />
        )}
      </div>
    )
}
