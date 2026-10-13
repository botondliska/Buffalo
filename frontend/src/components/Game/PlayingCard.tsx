import './PlayingCard.scss'

export type Card = {
  suit: 'hearts' | 'diamonds' | 'clubs' | 'spades'
  value: string
}

const SUIT_SYMBOLS: Record<Card['suit'], string> = { hearts: '♥', diamonds: '♦', clubs: '♣', spades: '♠' }

export default function PlayingCard({ card, className = '' }: { card: Card | null; className?: string }) {
  if (!card) {
    return (
      <div className={`card hidden-card ${className}`}>
        <div className="card-back-pattern" />
      </div>
    )
  }

  const suit = SUIT_SYMBOLS[card.suit]
  const corner = (
    <>
      <span className="card-value">{card.value}</span>
      <span className="card-suit">{suit}</span>
    </>
  )

  return (
    <div className={`card ${card.suit === 'hearts' || card.suit === 'diamonds' ? 'red' : 'black'} ${className}`}>
      <div className="card-top">{corner}</div>
      <div className="card-center">{suit}</div>
      <div className="card-bottom">{corner}</div>
    </div>
  )
}
