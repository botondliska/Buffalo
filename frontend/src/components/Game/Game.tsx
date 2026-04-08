import { useState, useEffect, useRef, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import './Game.scss'
import Blackjack from './Blackjack'
import Roulette from './Roulette'
import Slots from './Slots'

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
        <Roulette
          totalMoney={totalMoney}
          setTotalMoney={setTotalMoney}
          syncMoney={syncMoney}
          getHeaders={getHeaders}
          onClose={() => setShowRoulette(false)}
        />
      )}

      {showSlots && (
        <Slots
          totalMoney={totalMoney}
          setTotalMoney={setTotalMoney}
          syncMoney={syncMoney}
          getHeaders={getHeaders}
          onClose={() => setShowSlots(false)}
        />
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
