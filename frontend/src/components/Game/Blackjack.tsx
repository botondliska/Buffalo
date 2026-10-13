import { useEffect, useState } from 'react'
import { apiGet, apiPost, errorMessage } from '../../lib/api'
import { useWager, type MinigameProps } from './minigame'
import PlayingCard, { type Card } from './PlayingCard'
import WagerSlider from './WagerSlider'
import './Blackjack.scss'

type Outcome = 'blackjack' | 'push_blackjack' | 'bust' | 'dealer_bust' | 'dealer_wins' | 'win' | 'push'

type Round = {
  status: 'playing' | 'finished'
  outcome: Outcome | null
  player_hand: Card[]
  player_score: number
  dealer_hand: (Card | null)[]
  dealer_score: number | null
  new_balance: number
}

const OUTCOME_MESSAGES: Record<Outcome, string> = {
  push_blackjack: 'Push! Both have Blackjack.',
  blackjack: 'Blackjack! You win 3:2!',
  bust: 'Bust! You lose.',
  dealer_bust: 'Dealer Busts! You win!',
  dealer_wins: 'Dealer wins.',
  win: 'You win!',
  push: 'Push! It is a tie.',
}

function Hand({ cards }: { cards: (Card | null)[] }) {
  return (
    <div className="cards">
      {cards.map((card, index) => <PlayingCard key={index} card={card} />)}
    </div>
  )
}

export default function Blackjack({ totalMoney, setTotalMoney, syncProgress, onClose }: MinigameProps) {
  const wager = useWager({ totalMoney, syncProgress })
  const [round, setRound] = useState<Round | null>(null)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    apiGet<{ game: Round | null }>('/user/blackjack').then(data => data.game && setRound(data.game), () => {})
  }, [])

  async function act(request: () => Promise<Round>) {
    setBusy(true)
    setMessage('')

    try {
      const data = await request()
      setRound(data)
      setTotalMoney(data.new_balance)
      setMessage(data.outcome ? OUTCOME_MESSAGES[data.outcome] : '')
    } catch (err) {
      setMessage(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  const deal = () => act(async () => {
    await wager.ensurePlaceable()
    return apiPost<Round>('/user/blackjack/deal', { bet_amount: wager.amount })
  })

  return (
    <div className="minigame-overlay" onClick={onClose}>
      <div className="blackjack-panel" onClick={e => e.stopPropagation()}>
        <h2>Blackjack</h2>

        {!round ? (
          <>
            <WagerSlider wager={wager} />
            {message && <p className="roulette-error">{message}</p>}
            <div className="roulette-actions">
              <button className="roulette-spin-btn" onClick={deal} disabled={busy}>Deal</button>
              <button className="close-btn" onClick={onClose}>Close</button>
            </div>
          </>
        ) : (
          <>
            <h3>Dealer: {round.dealer_score ?? '?'}</h3>
            <Hand cards={round.dealer_hand} />
            {message && <h3 className="blackjack-message">{message}</h3>}
            <h3>You: {round.player_score}</h3>
            <Hand cards={round.player_hand} />

            <div className="roulette-actions">
              {round.status === 'playing' ? (
                <>
                  <button className="roulette-spin-btn" onClick={() => act(() => apiPost<Round>('/user/blackjack/hit'))} disabled={busy}>Hit</button>
                  <button className="close-btn" onClick={() => act(() => apiPost<Round>('/user/blackjack/stand'))} disabled={busy}>Stand</button>
                </>
              ) : (
                <>
                  <button className="roulette-spin-btn" onClick={() => { setRound(null); setMessage('') }}>Play Again</button>
                  <button className="close-btn" onClick={onClose}>Close</button>
                </>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  )
}
