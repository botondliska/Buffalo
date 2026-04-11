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

type MinigameKey = 'roulette' | 'slots' | 'blackjack'

function MinigameSelector({
  onClose,
  onSelect,
}: {
  onClose: () => void
  onSelect: (game: MinigameKey) => void
}) {
  return (
    <div className="minigame-selector-overlay" onClick={onClose}>
      <div className="minigame-selector-window" onClick={e => e.stopPropagation()}>
        <h2>Choose a Minigame</h2>
        <div className="minigame-selector-grid">
          <button type="button" className="minigame-selector-card roulette-card" onClick={() => onSelect('roulette')}>
            <img className="minigame-selector-image" src="/images/matu.jpg" alt="Roulette" />
            <span className="minigame-selector-copy">
              <span className="minigame-selector-title">Roulette</span>
              <span className="minigame-selector-subtitle">Single spin, big payout.</span>
            </span>
          </button>
          <button type="button" className="minigame-selector-card slots-card" onClick={() => onSelect('slots')}>
            <img className="minigame-selector-image" src="/images/oliver.jpg" alt="Slots 777" />
            <span className="minigame-selector-copy">
              <span className="minigame-selector-title">Slots 777</span>
              <span className="minigame-selector-subtitle">Classic reels and combos.</span>
            </span>
          </button>
          <button type="button" className="minigame-selector-card blackjack-card" onClick={() => onSelect('blackjack')}>
            <img className="minigame-selector-image" src="/images/kata.jpg" alt="Blackjack" />
            <span className="minigame-selector-copy">
              <span className="minigame-selector-title">Blackjack</span>
              <span className="minigame-selector-subtitle">Beat the dealer to 21.</span>
            </span>
          </button>
        </div>
        <div className="roulette-actions">
          <button type="button" className="close-btn" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  )
}

export default function Game() {
  const [totalMoney, setTotalMoney] = useState(0)
  const [totalTaps, setTotalTaps] = useState(0)
  const [showRoulette, setShowRoulette] = useState(false)
  const [showSlots, setShowSlots] = useState(false)
  const [showBlackjack, setShowBlackjack] = useState(false)
  const [showMinigameMenu, setShowMinigameMenu] = useState(false)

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
      'Accept': 'application/json',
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

    const collect = () => {
      const currentAmount = Number(dropDiv.dataset.amount || 0)
      if (currentAmount > 0) {
        addMoney(currentAmount)
        dropDiv.dataset.amount = '0'
        if (dropDiv.parentNode) dropDiv.parentNode.removeChild(dropDiv)
      }
    }

    dropDiv.addEventListener('pointerdown', collect)
    dropDiv.addEventListener('pointerenter', () => {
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

  function openMinigame(game: MinigameKey) {
    setShowRoulette(game === 'roulette')
    setShowSlots(game === 'slots')
    setShowBlackjack(game === 'blackjack')
    setShowMinigameMenu(false)
  }

  function handlePointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (showRoulette || showSlots || showBlackjack || showMinigameMenu) return

    const target = e.target as HTMLElement
    if (target.closest('.stats-trigger') || target.closest('.minigame-menu-trigger') || target.closest('.minigame-selector-window') || target.closest('.roulette-panel') || target.closest('.slots-panel') || target.closest('.blackjack-panel')) return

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
    if (showRoulette || showSlots || showBlackjack) return
    if (!isDraggingRef.current) return

    const viewport = viewportRef.current
    if (!viewport) return

    const items = viewport.querySelectorAll<HTMLElement>('.collectible-item')

    items.forEach(item => {
      const rect = item.getBoundingClientRect()
      const centerX = rect.left + rect.width / 2
      const centerY = rect.top + rect.height / 2
      const distance = Math.hypot(e.clientX - centerX, e.clientY - centerY)

      if (distance > 70) return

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
            className="minigame-menu-trigger"
            onClick={() => setShowMinigameMenu(true)}
            aria-haspopup="dialog"
            aria-expanded={showMinigameMenu}
          >
            <img src="/images/casino_icon.png" alt="Casino Icon" />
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

      {showMinigameMenu && (
        <MinigameSelector
          onClose={() => setShowMinigameMenu(false)}
          onSelect={openMinigame}
        />
      )}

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
