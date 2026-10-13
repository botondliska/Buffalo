import { money, type Wager } from './minigame'

export default function WagerSlider({ wager }: { wager: Wager }) {
  return (
    <label className="roulette-label">
      Bet amount: {wager.percent}% ({money(wager.amount)})
      <input
        className="western-slider"
        type="range"
        min="1"
        max="100"
        step="1"
        value={wager.percent}
        onChange={e => wager.setPercent(Number(e.target.value))}
      />
    </label>
  )
}
