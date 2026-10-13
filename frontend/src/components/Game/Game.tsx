import { useCallback, useEffect, useRef, useState, type ComponentType } from 'react'
import { useGameSync } from '../../hooks/useGameSync'
import Blackjack from './Blackjack'
import { money, type MinigameProps } from './minigame'
import Poker from './Poker'
import Roulette from './Roulette'
import Slots from './Slots'
import './Game.scss'

const MONEY_DROPS = [
  { amount: 1000, icon: '/images/matu.jpg' },
  { amount: 1000, icon: '/images/oliver.jpg' },
  { amount: 1000, icon: '/images/kata.jpg' },
]
const DROP_LIFETIME_MS = 5000
const ROLL_INTERVAL_MS = 100
const COLLECT_RADIUS = 70
const SPAWN_PADDING = 60

const MINIGAMES: { key: string; title: string; subtitle: string; image: string; Component: ComponentType<MinigameProps> }[] = [
  { key: 'roulette', title: 'Roulette', subtitle: 'Single spin, big payout.', image: '/images/roulette.png', Component: Roulette },
  { key: 'slots', title: 'Slots 777', subtitle: 'Classic reels and combos.', image: '/images/slots.png', Component: Slots },
  { key: 'blackjack', title: 'Blackjack', subtitle: 'Beat the dealer to 21.', image: '/images/blackjack.png', Component: Blackjack },
  { key: 'poker', title: "Texas Hold'em", subtitle: 'Multiplayer poker with friends.', image: '/images/poker.svg', Component: Poker },
]

function MinigameMenu({ onSelect, onClose }: { onSelect: (key: string) => void; onClose: () => void }) {
  return (
    <div className="minigame-overlay" onClick={onClose}>
      <div className="minigame-selector-window" onClick={e => e.stopPropagation()}>
        <h2>Choose a Minigame</h2>
        <div className="minigame-selector-grid">
          {MINIGAMES.map(game => (
            <button type="button" key={game.key} className={`minigame-selector-card minigame-${game.key}`} onClick={() => onSelect(game.key)}>
              <img src={game.image} alt={game.title} />
              <span>
                <span className="minigame-selector-title">{game.title}</span>
                <span className="minigame-selector-subtitle">{game.subtitle}</span>
              </span>
            </button>
          ))}
        </div>
        <div className="roulette-actions">
          <button type="button" className="close-btn" onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  )
}

export default function Game() {
  const { totalMoney, setTotalMoney, totalTaps, addMoney, nextRoll, syncProgress } = useGameSync()
  const [screen, setScreen] = useState<string | null>(null)
  const viewportRef = useRef<HTMLDivElement>(null)
  const rollingRef = useRef<ReturnType<typeof setInterval> | null>(null)

  const stopRolling = () => {
    if (rollingRef.current) clearInterval(rollingRef.current)
    rollingRef.current = null
  }

  useEffect(() => stopRolling, [])

  const collect = useCallback((drop: HTMLElement) => {
    const amount = Number(drop.dataset.amount)
    if (amount > 0) addMoney(amount)
    drop.dataset.amount = '0'
    drop.remove()
  }, [addMoney])

  const spawnDrop = useCallback(({ amount, icon }: (typeof MONEY_DROPS)[number]) => {
    const drop = document.createElement('div')
    drop.className = 'collectible-item'
    drop.style.left = `${SPAWN_PADDING + Math.random() * (window.innerWidth - SPAWN_PADDING * 2)}px`
    drop.style.top = `${SPAWN_PADDING + Math.random() * (window.innerHeight - SPAWN_PADDING * 2)}px`
    drop.dataset.amount = String(amount)
    drop.innerHTML = `<img src="${icon}" alt="drop"><span>${money(amount)}</span>`
    drop.addEventListener('pointerdown', () => collect(drop))
    drop.addEventListener('pointerenter', () => collect(drop))
    viewportRef.current?.appendChild(drop)
    setTimeout(() => drop.remove(), DROP_LIFETIME_MS)
  }, [collect])

  const roll = useCallback(() => {
    nextRoll()?.forEach(index => MONEY_DROPS[index] && spawnDrop(MONEY_DROPS[index]))
  }, [nextRoll, spawnDrop])

  function handlePointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (screen || (e.target as HTMLElement).closest('.game-hud')) return

    stopRolling()
    roll()
    rollingRef.current = setInterval(roll, ROLL_INTERVAL_MS)
  }

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (screen || !rollingRef.current) return

    viewportRef.current?.querySelectorAll<HTMLElement>('.collectible-item').forEach(drop => {
      const rect = drop.getBoundingClientRect()
      if (Math.hypot(e.clientX - rect.left - rect.width / 2, e.clientY - rect.top - rect.height / 2) <= COLLECT_RADIUS) {
        collect(drop)
      }
    })
  }

  const ActiveGame = MINIGAMES.find(game => game.key === screen)?.Component

  return (
    <div
      className="game-viewport"
      ref={viewportRef}
      onPointerDown={handlePointerDown}
      onPointerUp={stopRolling}
      onPointerLeave={stopRolling}
      onPointerCancel={stopRolling}
      onPointerMove={handlePointerMove}
    >
      <div className="game-hud">
        <button type="button" className="minigame-menu-trigger" onClick={() => setScreen('menu')} aria-haspopup="dialog">
          <img src="/images/casino_icon.png" alt="Minigames" />
        </button>
        <div className="money-display" aria-label="Accumulated money">{money(totalMoney)}</div>
      </div>

      <div className="instruction">
        <h1>BUFFALO</h1>
        <p>Touch and drag to collect cash drops</p>
        <p className="attempts">All-time taps: {totalTaps}</p>
      </div>

      {screen === 'menu' && <MinigameMenu onSelect={setScreen} onClose={() => setScreen(null)} />}
      {ActiveGame && (
        <ActiveGame totalMoney={totalMoney} setTotalMoney={setTotalMoney} syncProgress={syncProgress} onClose={() => setScreen(null)} />
      )}
    </div>
  )
}
